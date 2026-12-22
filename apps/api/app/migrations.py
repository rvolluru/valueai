"""Explicit versioned migrations. Run before starting API/workers, not in jobs."""
from __future__ import annotations

import argparse
import json

from .db import Database, utc_now_iso


def _baseline(db):
    db._bootstrap_schema()


def _analysis_history(db):
    db.execute("""CREATE TABLE IF NOT EXISTS analysis_listing_links (
        item_id TEXT NOT NULL, listing_id TEXT NOT NULL, owner_subject TEXT NOT NULL,
        job_id TEXT, created_at TEXT NOT NULL, PRIMARY KEY (item_id, listing_id))""")
    # Only backfill relationships established by stored IDs, never inferred ownership.
    for source in ("SELECT source_item_id, listing_id, owner_subject, NULL, created_at FROM listings WHERE source_item_id IS NOT NULL",
                   "SELECT result_item_id, listing_id, owner_subject, job_id, created_at FROM listing_analysis_jobs WHERE result_item_id IS NOT NULL"):
        db.execute("INSERT INTO analysis_listing_links (item_id, listing_id, owner_subject, job_id, created_at) "
                   + source + " ON CONFLICT (item_id, listing_id) DO NOTHING")
    db.commit()


def _media_urls(db):
    db.migrate_listing_media_urls_to_http()


def _pipeline_components(db):
    db.execute("""CREATE TABLE IF NOT EXISTS listing_pipeline_components (
        job_id TEXT NOT NULL, component TEXT NOT NULL, inputs_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0,
        error TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (job_id, component))""")
    db.execute("CREATE INDEX IF NOT EXISTS idx_analysis_jobs_listing_owner_created "
               "ON listing_analysis_jobs (listing_id, owner_subject, created_at)")
    db.commit()


def _product_identities(db):
    db.execute("""CREATE TABLE IF NOT EXISTS product_identities (
        fingerprint TEXT PRIMARY KEY, identity_json TEXT NOT NULL,
        created_at TEXT NOT NULL)""")
    db.commit()


def _listing_product_identities(db):
    db.execute("""CREATE TABLE IF NOT EXISTS listing_product_identities (
        owner_subject TEXT NOT NULL, listing_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
        identity_json TEXT NOT NULL, created_at TEXT NOT NULL,
        PRIMARY KEY (owner_subject, listing_id, fingerprint))""")
    # Do not import unscoped identities: their listing/owner cannot be established.
    db.commit()


# Add a new version for future changes; do not edit an already-applied migration.
def _pricing_research_snapshots(db):
    db.execute("""CREATE TABLE IF NOT EXISTS pricing_research_snapshots (
        snapshot_id TEXT PRIMARY KEY, research_key TEXT NOT NULL,
        snapshot_json TEXT NOT NULL, created_at TEXT NOT NULL)""")
    db.execute("CREATE INDEX IF NOT EXISTS idx_research_snapshots_key_created "
               "ON pricing_research_snapshots (research_key, created_at)")
    db.commit()


def _listing_pricing_models(db):
    db.execute("""CREATE TABLE IF NOT EXISTS listing_pricing_models (
        listing_id TEXT PRIMARY KEY, owner_subject TEXT NOT NULL,
        model TEXT NOT NULL, reason TEXT NOT NULL, assigned_at TEXT NOT NULL)""")
    # All existing listings belong to the pre-rollout GPT-5 cohort. Migration is
    # explicit and one-time; never repeat this backfill in request/job code.
    db.execute("INSERT INTO listing_pricing_models (listing_id,owner_subject,model,reason,assigned_at) "
        f"SELECT listing_id,owner_subject,'gpt-5','legacy_existing_listing',{db.param} FROM listings WHERE 1=1 "
        "ON CONFLICT (listing_id) DO NOTHING", (utc_now_iso(),))
    db.commit()


def _listing_agent_sessions(db):
    db.execute("""CREATE TABLE IF NOT EXISTS listing_agent_sessions (
        session_id TEXT PRIMARY KEY, owner_subject TEXT NOT NULL, revision INTEGER NOT NULL,
        state_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    db.execute("CREATE INDEX IF NOT EXISTS idx_listing_agent_owner ON listing_agent_sessions (owner_subject, updated_at)")
    db.execute("""CREATE TABLE IF NOT EXISTS listing_agent_requests (
        session_id TEXT NOT NULL, request_id TEXT NOT NULL, input_hash TEXT NOT NULL,
        status TEXT NOT NULL, result_json TEXT, updated_at TEXT NOT NULL,
        PRIMARY KEY (session_id, request_id))""")
    db.execute("""CREATE TABLE IF NOT EXISTS listing_agent_tools (
        session_id TEXT NOT NULL, tool_key TEXT NOT NULL, name TEXT NOT NULL,
        status TEXT NOT NULL, result_json TEXT, updated_at TEXT NOT NULL,
        PRIMARY KEY (session_id, tool_key))""")
    db.commit()


def _assistant_conversations(db):
    db.execute('''CREATE TABLE IF NOT EXISTS assistant_conversations (
        conversation_id TEXT PRIMARY KEY, owner_subject TEXT NOT NULL,
        revision INTEGER NOT NULL, state_json TEXT NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL)''')
    db.execute('''CREATE TABLE IF NOT EXISTS assistant_conversation_turns (
        conversation_id TEXT NOT NULL, request_id TEXT NOT NULL,
        input_hash TEXT NOT NULL, result_json TEXT NOT NULL, created_at TEXT NOT NULL,
        PRIMARY KEY (conversation_id, request_id))''')
    db.execute('CREATE INDEX IF NOT EXISTS idx_assistant_conversation_owner ON assistant_conversations (owner_subject, updated_at)')
    db.commit()


def _daily_match_feed(db):
    db.execute('''CREATE TABLE IF NOT EXISTS email_update_preferences (
        email TEXT PRIMARY KEY, unsubscribed INTEGER NOT NULL DEFAULT 0,
        token TEXT NOT NULL, updated_at TEXT NOT NULL)''')
    db.execute('''CREATE TABLE IF NOT EXISTS match_feed_observations (
        owner_subject TEXT NOT NULL, source_id TEXT NOT NULL, target_id TEXT NOT NULL,
        first_seen_at TEXT NOT NULL, PRIMARY KEY (owner_subject, source_id, target_id))''')
    db.execute('''CREATE TABLE IF NOT EXISTS match_feed_baselines (
        owner_subject TEXT PRIMARY KEY, created_at TEXT NOT NULL)''')
    db.execute('''CREATE TABLE IF NOT EXISTS match_feed_deliveries (
        email TEXT NOT NULL, day TEXT NOT NULL, status TEXT NOT NULL,
        created_at TEXT NOT NULL, PRIMARY KEY (email, day))''')
    db.commit()


def _invitation_trials(db):
    db.execute("""CREATE TABLE IF NOT EXISTS invitation_trial_offers (
        offer_id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, code_hint TEXT NOT NULL,
        config_json TEXT NOT NULL, active INTEGER NOT NULL, created_by TEXT NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS invitation_trial_redemptions (
        redemption_id TEXT PRIMARY KEY, offer_id TEXT NOT NULL REFERENCES invitation_trial_offers(offer_id),
        owner_subject TEXT NOT NULL, email TEXT NOT NULL, plan TEXT NOT NULL, state TEXT NOT NULL,
        starts_at TEXT, ends_at TEXT, end_behavior TEXT NOT NULL, config_json TEXT NOT NULL,
        checkout_session_id TEXT UNIQUE, reserved_until TEXT NOT NULL, created_at TEXT NOT NULL,
        consent_at TEXT NOT NULL, consent_text TEXT NOT NULL)""")
    db.execute("CREATE INDEX IF NOT EXISTS invitation_trial_owner ON invitation_trial_redemptions(owner_subject,state)")
    db.execute("CREATE INDEX IF NOT EXISTS invitation_trial_offer ON invitation_trial_redemptions(offer_id,state)")
    db.execute("""CREATE TABLE IF NOT EXISTS invitation_trial_attempts (
        owner_subject TEXT NOT NULL, bucket TEXT NOT NULL, attempts INTEGER NOT NULL,
        PRIMARY KEY(owner_subject,bucket))""")
    db.execute("""CREATE TABLE IF NOT EXISTS invitation_trial_audit (
        audit_id TEXT PRIMARY KEY, offer_id TEXT NOT NULL, actor_subject TEXT NOT NULL,
        action TEXT NOT NULL, created_at TEXT NOT NULL)""")
    db.commit()


def _trial_listing_allowances(db):
    if db._sqlite_conn is not None:
        columns = {row[1] for row in db.fetchall('PRAGMA table_info(invitation_trial_redemptions)')}
        if 'stripe_subscription_id' not in columns:
            db.execute('ALTER TABLE invitation_trial_redemptions ADD COLUMN stripe_subscription_id TEXT')
    else:
        db.execute('ALTER TABLE invitation_trial_redemptions ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT')
    db.execute("""CREATE TABLE IF NOT EXISTS invitation_trial_listing_usage (
        listing_id TEXT PRIMARY KEY, redemption_id TEXT NOT NULL REFERENCES invitation_trial_redemptions(redemption_id),
        created_at TEXT NOT NULL)""")
    db.execute("CREATE INDEX IF NOT EXISTS invitation_trial_usage_grant ON invitation_trial_listing_usage(redemption_id)")
    db.commit()


def _profile_usernames(db):
    from .usernames import resolve_username
    if db._sqlite_conn is not None:
        columns = {row[1] for row in db.fetchall('PRAGMA table_info(user_profiles)')}
        if 'username' not in columns:
            db.execute('ALTER TABLE user_profiles ADD COLUMN username TEXT')
    else:
        db.execute('ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS username TEXT')
    for row in db.fetchall('SELECT owner_subject, first_name, last_name FROM user_profiles WHERE username IS NULL ORDER BY created_at, owner_subject'):
        username = resolve_username(db, row[0], None, row[1], row[2])
        db.execute(f'UPDATE user_profiles SET username = {db.param} WHERE owner_subject = {db.param}', (username, row[0]))
    db.execute('CREATE UNIQUE INDEX IF NOT EXISTS user_profiles_username_unique ON user_profiles(username)')
    db.commit()


def _access_requests(db):
    db.execute("""CREATE TABLE IF NOT EXISTS access_requests (
        request_id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, data_json TEXT NOT NULL,
        consent_text TEXT NOT NULL, consent_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    db.execute('CREATE TABLE IF NOT EXISTS access_request_attempts (identity TEXT NOT NULL, bucket TEXT NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(identity, bucket))')
    db.commit()


def _shipping_label_purchases(db):
    db.execute("""CREATE TABLE IF NOT EXISTS shipping_label_purchases (
        purchase_id TEXT PRIMARY KEY, offer_id TEXT NOT NULL, owner_subject TEXT NOT NULL,
        rate_id TEXT NOT NULL, status TEXT NOT NULL, result_json TEXT NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        UNIQUE(offer_id,owner_subject))""")
    db.execute("""CREATE TABLE IF NOT EXISTS shipping_label_quotes (
        rate_id TEXT PRIMARY KEY, offer_id TEXT NOT NULL, owner_subject TEXT NOT NULL,
        snapshot_json TEXT NOT NULL, expires_at TEXT NOT NULL)""")
    db.commit()


def _shipping_rate_logs(db):
    db.execute("""CREATE TABLE IF NOT EXISTS shipping_rate_logs (
        log_id TEXT PRIMARY KEY, offer_id TEXT NOT NULL, owner_subject TEXT NOT NULL,
        listing_id TEXT, created_at TEXT NOT NULL, status TEXT NOT NULL,
        selected_rate_id TEXT, selection_reason TEXT NOT NULL, response_json TEXT NOT NULL)""")
    db.execute("CREATE INDEX IF NOT EXISTS idx_shipping_rate_logs_created ON shipping_rate_logs(created_at)")


def _shipping_label_history(db):
    db.execute("""CREATE TABLE IF NOT EXISTS shipping_label_purchase_history (
        purchase_id TEXT PRIMARY KEY, offer_id TEXT NOT NULL, owner_subject TEXT NOT NULL,
        rate_id TEXT NOT NULL, status TEXT NOT NULL, result_json TEXT NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")


def _listing_subcategories(db):
    from .listing_subcategories import analysis_subcategory
    if db._sqlite_conn is not None:
        columns = {row[1] for row in db.fetchall('PRAGMA table_info(listings)')}
        if 'subcategory' not in columns:
            db.execute('ALTER TABLE listings ADD COLUMN subcategory TEXT')
    else:
        db.execute('ALTER TABLE listings ADD COLUMN IF NOT EXISTS subcategory TEXT')
    for listing_id, category, raw in db.fetchall('SELECT listing_id, category, analysis_json FROM listings WHERE subcategory IS NULL'):
        try:
            subcategory = analysis_subcategory(category, json.loads(raw or '{}'))
        except (ValueError, TypeError):
            subcategory = None
        if subcategory:
            db.execute(f'UPDATE listings SET subcategory={db.param} WHERE listing_id={db.param}', (subcategory, listing_id))
    db.commit()


def _listing_size_details(db):
    if db._sqlite_conn is not None:
        columns = {row[1] for row in db.fetchall('PRAGMA table_info(listings)')}
        if 'size_details_json' not in columns:
            db.execute('ALTER TABLE listings ADD COLUMN size_details_json TEXT')
    else:
        db.execute('ALTER TABLE listings ADD COLUMN IF NOT EXISTS size_details_json TEXT')
    # Existing numeric sizes have no reliable tag-system provenance. Do not guess.
    db.commit()


def _notification_delivery(db):
    db.execute("""CREATE TABLE IF NOT EXISTS notification_policy (
        policy_id INTEGER PRIMARY KEY, installed_at TEXT NOT NULL)""")
    db.execute(f"INSERT INTO notification_policy VALUES (1,{db.param}) ON CONFLICT(policy_id) DO NOTHING", (utc_now_iso(),))
    db.execute("""CREATE TABLE IF NOT EXISTS notification_events (
        event_id TEXT PRIMARY KEY,payload_json TEXT NOT NULL,occurred_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,created_at TEXT NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS notification_deliveries (
        event_id TEXT NOT NULL,owner_subject TEXT NOT NULL,channel TEXT NOT NULL,state TEXT NOT NULL,
        attempts INTEGER NOT NULL,next_attempt_at TEXT NOT NULL,updated_at TEXT NOT NULL,last_result TEXT,
        PRIMARY KEY(event_id,owner_subject,channel))""")
    db.execute("CREATE INDEX IF NOT EXISTS idx_notification_delivery_pending ON notification_deliveries(state,next_attempt_at)")
    db.execute("""CREATE TABLE IF NOT EXISTS notification_delivery_attempts (
        event_id TEXT NOT NULL,owner_subject TEXT NOT NULL,channel TEXT NOT NULL,attempt INTEGER NOT NULL,
        started_at TEXT NOT NULL,completed_at TEXT,state TEXT NOT NULL,result TEXT,
        PRIMARY KEY(event_id,owner_subject,channel,attempt))""")
    # Preserve existing history but seed deduplication without replaying it.
    from .notification_delivery import _event, event_id
    cursor = db._sqlite_conn.cursor() if db._sqlite_conn is not None else db._pg.cursor()
    try:
        for row in db.fetchall("SELECT notification_id,owner_subject,actor_subject,type,title,body,entity_id,action_tab,created_at FROM user_notifications ORDER BY created_at"):
            notice = dict(zip(['notification_id','owner_subject','actor_subject','type','title','body','entity_id','action_tab','created_at'],row))
            key = event_id('notification', *(notice.get(k) for k in ('owner_subject','actor_subject','type','entity_id','title','body')))
            _event(cursor,db.param,key,{'kind':'notification','recipients':[{'owner_subject':notice['owner_subject'],'notification':notice,'channels':['push']}]},notice['created_at'],alertable=False)
        for sid,owner,offer,url,number,created in db.fetchall("SELECT shipment_id,from_subject,offer_id,label_url,tracking_number,created_at FROM trade_shipments WHERE COALESCE(label_url,'')<>''"):
            _event(cursor,db.param,event_id('label',sid,number),{'kind':'label','shipment_id':sid,'offer_id':offer,'label_url':url,'recipients':[{'owner_subject':owner,'channels':['email']}]},created,alertable=False)
    finally:
        cursor.close()
    db.commit()


def _notification_semantic_identity(db):
    # Display wording is not a domain-event identity. Seed the corrected keys
    # without replaying or modifying historical notifications/delivery outcomes.
    from .notification_delivery import _event, event_id
    cursor = db._sqlite_conn.cursor() if db._sqlite_conn is not None else db._pg.cursor()
    try:
        for row in db.fetchall("SELECT notification_id,owner_subject,actor_subject,type,title,body,entity_id,action_tab,created_at FROM user_notifications ORDER BY created_at"):
            notice=dict(zip(['notification_id','owner_subject','actor_subject','type','title','body','entity_id','action_tab','created_at'],row))
            key=event_id('notification', *(notice.get(k) for k in ('owner_subject','actor_subject','type','entity_id')))
            _event(cursor,db.param,key,{'kind':'notification','recipients':[{'owner_subject':notice['owner_subject'],'notification':notice,'channels':['push']}]},notice['created_at'],alertable=False)
    finally:
        cursor.close()
    db.commit()


def _notification_email_batches(db):
    db.execute("""CREATE TABLE IF NOT EXISTS notification_email_groups (
        owner_subject TEXT NOT NULL,category TEXT NOT NULL,active_batch_id TEXT,next_batch_at TEXT NOT NULL,
        PRIMARY KEY(owner_subject,category))""")
    db.execute("""CREATE TABLE IF NOT EXISTS notification_email_members (
        event_id TEXT NOT NULL,owner_subject TEXT NOT NULL,batch_id TEXT NOT NULL,
        PRIMARY KEY(event_id,owner_subject))""")
    db.execute("CREATE INDEX IF NOT EXISTS idx_notification_email_batch_members ON notification_email_members(batch_id)")
    db.commit()


def _payment_method_availability(db):
    if 'invalid_reason' not in db._schema_columns().get('user_payment_methods', set()):
        db.execute('ALTER TABLE user_payment_methods ADD COLUMN invalid_reason TEXT')
    db.execute('CREATE TABLE IF NOT EXISTS payment_method_checks (owner_subject TEXT NOT NULL, provider_token TEXT NOT NULL, checked_at TEXT NOT NULL, PRIMARY KEY (owner_subject,provider_token))')
    db.commit()


MIGRATIONS = (
    ("0001_application_schema", _baseline),
    ("0002_analysis_listing_links", _analysis_history),
    ("0003_listing_media_urls", _media_urls),
    ("0004_listing_pipeline_components", _pipeline_components),
    ("0005_product_identities", _product_identities),
    ("0006_listing_product_identities", _listing_product_identities),
    ("0007_pricing_research_snapshots", _pricing_research_snapshots),
    ("0008_listing_pricing_models", _listing_pricing_models),
    ("0009_listing_agent_sessions", _listing_agent_sessions),
    ("0010_assistant_conversations", _assistant_conversations),
    ("0011_daily_match_feed", _daily_match_feed),
    ("0012_invitation_trials", _invitation_trials),
    ("0013_trial_listing_allowances", _trial_listing_allowances),
    ("0014_profile_usernames", _profile_usernames),
    ("0015_access_requests", _access_requests),
    ("0016_shipping_label_purchases", _shipping_label_purchases),
    ("0017_shipping_rate_logs", _shipping_rate_logs),
    ("0018_shipping_label_history", _shipping_label_history),
    ("0019_listing_subcategories", _listing_subcategories),
    ("0020_listing_size_details", _listing_size_details),
    ("0021_notification_delivery", _notification_delivery),
    ("0022_notification_semantic_identity", _notification_semantic_identity),
    ("0023_notification_email_batches", _notification_email_batches),
    ("0024_payment_method_availability", _payment_method_availability),
)


def migrate(db: Database) -> list[str]:
    # Schema changes need a longer bounded wait than ordinary API queries.
    # These settings affect this migration connection only, never live services.
    if db._pg is not None:
        db.execute("SET lock_timeout = '30s'")
        db.execute("SET statement_timeout = '180s'")
        db.commit()
    with db.analysis_execution_lock("schema-migrations") as acquired:
        if not acquired:
            raise RuntimeError("Another schema migration is running; no changes applied by this runner")
        db.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)")
        db.commit()
        applied = {row[0] for row in db.fetchall("SELECT version FROM schema_migrations")}
        db.commit()
        completed = []
        for version, operation in MIGRATIONS:
            if version in applied:
                continue
            try:
                operation(db)
                db.execute(f"INSERT INTO schema_migrations (version, applied_at) VALUES ({db.param}, {db.param})",
                           (version, utc_now_iso()))
                db.commit()
            except Exception:
                if db._pg is not None:
                    db._pg.rollback()
                elif db._sqlite_conn is not None:
                    db._sqlite_conn.rollback()
                raise
            completed.append(version)
        return completed


def main():
    from .settings import get_settings
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Read-only schema readiness check")
    args = parser.parse_args()
    db = Database(get_settings().database_url)
    try:
        if args.check:
            db.verify_schema()
            print(json.dumps({"schema_ready": True}))
        else:
            print(json.dumps({"migrations_applied": migrate(db)}))
    finally:
        db.close()


if __name__ == "__main__":
    main()
