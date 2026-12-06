"""Keep copied staging accounts and device tokens out of customer delivery."""
import re


def is_staging(settings):
    return str(getattr(settings, 'app_env', 'local')).strip().lower() == 'staging'


def email_recipient(settings, recipient):
    original = str(recipient or '').strip()
    if not original or not is_staging(settings):
        return original
    target = str(getattr(settings, 'staging_notification_email', 'success@simulator.amazonses.com') or '').strip()
    # Invalid/empty sandbox configuration must never fall through to the customer.
    return target if re.fullmatch(r'[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+', target) else ''


def email_subject(settings, subject):
    return '[STAGING] ' + subject if is_staging(settings) and not subject.startswith('[STAGING] ') else subject


def push_allowed(settings, owner):
    if not is_staging(settings):
        return True
    allowed = {x.strip() for x in getattr(settings, 'staging_push_allowed_subjects', '').split(',') if x.strip()}
    return owner in allowed
