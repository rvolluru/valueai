"""Transactional payment receipts, deduplicated by captured Stripe charge."""
from datetime import datetime, timezone, timedelta
from html import escape
from email.message import EmailMessage
import smtplib
import boto3
from .db import utc_now_iso
from .notification_delivery import transaction, _event, event_id, ses_client, email_failure
from .notification_policy import email_recipient, email_subject


def queue_receipt(db, charge):
    if not charge.get('id') or not charge.get('paid') or not charge.get('captured') or int(charge.get('amount') or 0) <= 0:
        return None
    billing = db.get_billing_profile_by_stripe_customer_id(str(charge.get('customer') or ''))
    if not billing or not billing.get('owner_subject'):
        return None
    owner = billing['owner_subject']
    card = (charge.get('payment_method_details') or {}).get('card') or {}
    payload = {'kind':'payment_receipt','charge_id':charge['id'],
        'amount':charge['amount'],'currency':charge.get('currency') or 'usd',
        'paid_at':datetime.fromtimestamp(charge['created'],timezone.utc).isoformat(),
        'description':charge.get('description') or 'JOUFT payment',
        'receipt_url':charge.get('receipt_url'), 'brand':card.get('brand'), 'last4':card.get('last4'),
        'test_mode':not charge.get('livemode',False),
        'recipients':[{'owner_subject':owner,'channels':['payment_email']}]}
    key=event_id('payment-receipt',charge['id'])
    with transaction(db) as (cursor,p):
        _event(cursor,p,key,payload,utc_now_iso(),ttl=timedelta(days=7))
    return key


def receipt_content(payment):
    amount=f"{payment['currency'].upper()} {payment['amount']/100:.2f}"
    from .item_value_privacy import item_value_text
    rows=[('Payment',item_value_text(payment['description'])),('Amount paid',amount),('Date (UTC)',payment['paid_at']),
          ('Transaction',payment['charge_id']),('Status','Paid')]
    if payment.get('last4'):
        rows.append(('Card',f"{payment.get('brand') or 'Card'} •••• {payment['last4']}"))
    if payment.get('test_mode'):rows.append(('Environment','Test payment — no live charge'))
    url=str(payment.get('receipt_url') or '')
    url=url if url.startswith('https://') else ''
    text='JOUFT payment receipt\n\n'+'\n'.join(f'{key}: {value}' for key,value in rows)
    if url:text+='\n\nView receipt: '+url
    html='<html><body style="background:#faf7f1;color:#202630;font-family:Arial,sans-serif;padding:24px"><div style="max-width:600px;margin:auto"><h1 style="color:#53191f;font-family:Georgia,serif">JOUFT™</h1><h2>Payment receipt</h2><p>Thank you. Your payment was successful.</p><table>'+''.join(f'<tr><th style="text-align:left;padding:8px">{escape(str(key))}</th><td style="padding:8px">{escape(str(value))}</td></tr>' for key,value in rows)+'</table>'
    if url:html+=f'<p><a href="{escape(url,quote=True)}" style="color:#53191f">View Stripe receipt</a></p>'
    html+='</div></body></html>'
    return 'Your JOUFT payment receipt — '+amount,text,html


def send_receipt(db,settings,owner,payment):
    from .main import _subject_shipping_snapshot
    person=_subject_shipping_snapshot(db,owner,settings)
    recipient=email_recipient(settings,person.get('email'))
    sender=str(settings.notification_from_email or settings.ses_from_email or settings.smtp_from_email or '').strip()
    if not recipient or not sender:return 'rejected_receipt_email_not_configured'
    if payment.get('kind') == 'card_expiring':
        from .payment_method_maintenance import reminder_content
        subject,text,html=reminder_content(payment)
    else:
        subject,text,html=receipt_content(payment)
    subject=email_subject(settings,subject)
    # Do not fall back after ambiguous acceptance; the durable delivery ledger
    # leaves such outcomes for operator review instead of sending duplicates.
    if settings.email_provider=='smtp' or (settings.email_provider=='auto' and not settings.ses_from_email and settings.smtp_host):
        if not settings.smtp_host:return 'rejected_smtp_not_configured'
        message=EmailMessage();message['Subject']=subject;message['From']=sender;message['To']=recipient
        message.set_content(text);message.add_alternative(html,subtype='html')
        try:
            with smtplib.SMTP(settings.smtp_host,int(settings.smtp_port),timeout=20) as client:
                if settings.smtp_use_tls:client.starttls()
                if settings.smtp_username:client.login(settings.smtp_username,settings.smtp_password or '')
                client.send_message(message)
            return 'sent_smtp'
        except smtplib.SMTPRecipientsRefused:return 'rejected_smtp_recipient'
        except Exception:return 'unknown_smtp_receipt'
    try:
        session=boto3.session.Session(aws_access_key_id=settings.ses_access_key_id or None,
            aws_secret_access_key=settings.ses_secret_access_key or None,
            aws_session_token=settings.ses_session_token or None,region_name=settings.ses_region or settings.aws_region or 'us-east-1')
        ses_client(session,settings.ses_endpoint_url or None).send_email(Source=sender,Destination={'ToAddresses':[recipient]},
            Message={'Subject':{'Data':subject,'Charset':'UTF-8'},'Body':{'Text':{'Data':text,'Charset':'UTF-8'},'Html':{'Data':html,'Charset':'UTF-8'}}})
        return 'sent_ses'
    except Exception as error:return email_failure(error)
