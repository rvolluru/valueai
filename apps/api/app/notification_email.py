"""Render one branded shipping summary for one account/category."""
from email.message import EmailMessage
from html import escape
import smtplib
from urllib.parse import urlparse, quote, urlsplit, urlunsplit

import boto3
from .notification_delivery import email_failure, ses_client
from .notification_policy import email_recipient, email_subject


def category(payload):
    if payload['kind'] in ('label', 'reminder'):
        return 'ready_to_ship'
    return 'tracking:' + str(payload.get('tracking_status') or 'updated')


def trade_url(settings):
    base = str(settings.public_app_url or '').rstrip('/')
    parsed = urlparse(base)
    if parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username or parsed.password or (
        settings.app_env in ('prod', 'staging') and parsed.hostname in ('localhost', '127.0.0.1')):
        base = 'https://staging.jouft.com' if settings.app_env == 'staging' else 'https://jouft.com'
    return base + '/?tab=inbox'


def shipment_links(item, url):
    parsed = urlsplit(url)
    root = urlunsplit((parsed.scheme, parsed.netloc, '', '', ''))
    trade = root + '/?tab=inbox&offer=' + quote(str(item.get('offer_id') or ''), safe='')
    number = quote(str(item.get('tracking_number') or ''), safe='')
    carrier = str(item.get('carrier') or '').strip().lower()
    destinations = {
        'usps': 'https://tools.usps.com/go/TrackConfirmAction?tLabels=',
        'ups': 'https://www.ups.com/track?tracknum=',
        'fedex': 'https://www.fedex.com/fedextrack/?trknbr=',
        'dhl': 'https://www.dhl.com/global-en/home/tracking.html?tracking-id=',
        'dhl_express': 'https://www.dhl.com/global-en/home/tracking.html?tracking-id=',
    }
    tracking = destinations[carrier] + number if number and carrier in destinations else trade
    return trade, tracking, root + '/ui/branding/jouft-logo.png'


def render(customer_name, status_category, items, url):
    count = len(items)
    status = {'ready_to_ship': 'ready to ship', 'tracking:shipped': 'in transit',
        'tracking:out_for_delivery': 'out for delivery', 'tracking:delivered': 'delivered',
        'tracking:returned': 'returned', 'tracking:exception': 'with a delivery issue'}.get(status_category, 'updated')
    subject = f'Jouft: {count} shipment{"s" if count != 1 else ""} {status}'
    heading = f'{count} SHIPMENTS {status.upper()}' if count != 1 else 'YOUR SHIPMENT: ' + status.upper()
    text = ['JOUFT', '', heading, '', f'Hi {customer_name or "there"},', '',
        f'Here {"are your shipping updates" if count != 1 else "is your shipping update"}, grouped together.', '']
    cards = []
    for item in items:
        from .item_value_privacy import item_value_text
        title = item_value_text(item.get('item_title') or 'Trade shipment')
        trade_link, tracking_link, _ = shipment_links(item, url)
        text.extend([title, 'Trade: ' + str(item.get('offer_id') or ''),
            'Tracking: ' + str(item.get('tracking_number') or 'Pending'),
            'Carrier: ' + str(item.get('carrier') or 'Carrier'), 'Service: ' + str(item.get('service_level') or '')])
        text.extend(['View trade: ' + trade_link, 'Track shipment: ' + tracking_link])
        rows = [('TRADE NUMBER', item.get('offer_id')), ('TRACKING NUMBER', item.get('tracking_number') or 'Pending'),
                ('CARRIER', item.get('carrier')), ('SERVICE', item.get('service_level'))]
        if item.get('status_details'):
            rows.append(('DETAILS', item['status_details']));text.append('Details: ' + str(item['status_details']))
        if item.get('tracking_eta'):
            rows.append(('ESTIMATED DELIVERY', item['tracking_eta']));text.append('Estimated delivery: ' + str(item['tracking_eta']))
        label = str(item.get('label_url') or '')
        link = ''
        if urlparse(label).scheme in ('https', 'http'):
            link = '<p><a style="color:#111" href="' + escape(label, quote=True) + '">VIEW SHIPPING LABEL</a></p>'
            text.append('View shipping label: ' + label)
        text.append('')
        details = ''.join('<p style="margin:0 0 12px;font-size:14px;line-height:1.6;word-break:break-word"><span style="font-size:11px;letter-spacing:1px">' + escape(key) + '</span><br>' + ('<a style="color:#111;text-decoration:underline" href="' + escape(trade_link if key == 'TRADE NUMBER' else tracking_link, quote=True) + '">' + escape(str(value)) + '</a>' if key in ('TRADE NUMBER', 'TRACKING NUMBER') and value != 'Pending' else escape(str(value))) + '</p>' for key, value in rows if value)
        cards.append('<tr><td style="padding:26px 0;border-top:1px solid #dddddd"><h2 style="margin:0 0 20px;font-size:21px;line-height:1.3">' + escape(title) + '</h2>' + details + link + '</td></tr>')
    text.extend(['View your trades: ' + url, '', 'Jouft'])
    html = '''<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#fff;color:#111;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="640" style="width:100%;max-width:640px" cellpadding="0" cellspacing="0"><tr><td style="padding:32px 28px 44px"><a href="''' + escape(url, quote=True) + '''" style="color:#111;text-decoration:none">__JOUFT_LOGO__</a><h1 style="margin:56px 0 32px;font-size:36px;line-height:1.15;font-weight:800;letter-spacing:-1px">''' + escape(heading) + '</h1><p style="font-size:17px;line-height:1.6">Hi ' + escape(customer_name or 'there') + ',</p><p style="font-size:17px;line-height:1.6;margin-bottom:30px">Your shipping updates are together below. Open your trades for the latest details.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + ''.join(cards) + '</table><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#000000"><a href="' + escape(url, quote=True) + '" style="display:inline-block;padding:22px 36px;color:#fff;text-decoration:none;font-size:16px;font-weight:700;letter-spacing:.5px">VIEW YOUR TRADES</a></td></tr></table><p style="margin:40px 0 0;border-top:1px solid #ddd;padding-top:20px;font-size:12px;line-height:1.6;color:#666">Shipping updates for your Jouft trades.</p></td></tr></table></td></tr></table></body></html>'
    logo_url = shipment_links({}, url)[2]
    html = html.replace('__JOUFT_LOGO__', '<img src="' + escape(logo_url, quote=True) + '" alt="Jouft" width="190" style="display:block;width:190px;max-width:100%;height:auto;border:0">', 1)
    return subject, '\n'.join(text), html


def send_group(*, settings, to_email, customer_name, status_category, items):
    recipient = email_recipient(settings, to_email)
    if not recipient:
        return 'skipped_no_recipient'
    sender = settings.notification_from_email or settings.ses_from_email or settings.smtp_from_email
    if not sender:
        return 'skipped_not_configured'
    subject, text, html = render(customer_name, status_category, items, trade_url(settings))
    subject = email_subject(settings, subject)
    provider = str(settings.email_provider or 'auto').lower()
    if provider != 'smtp':
        try:
            session = boto3.session.Session(aws_access_key_id=settings.ses_access_key_id or None,
                aws_secret_access_key=settings.ses_secret_access_key or None,
                aws_session_token=settings.ses_session_token or None, region_name=settings.ses_region or settings.aws_region)
            ses_client(session, settings.ses_endpoint_url or None).send_email(Source=sender,
                Destination={'ToAddresses': [recipient]}, Message={'Subject': {'Data': subject, 'Charset': 'UTF-8'},
                'Body': {'Text': {'Data': text, 'Charset': 'UTF-8'}, 'Html': {'Data': html, 'Charset': 'UTF-8'}}})
            return 'sent_ses'
        except Exception as exc:
            result = email_failure(exc)
            if provider == 'ses' or result.startswith('unknown') or not settings.smtp_host:
                return result
    if not settings.smtp_host:
        return 'skipped_not_configured'
    message = EmailMessage();message['From'] = sender;message['To'] = recipient;message['Subject'] = subject
    message.set_content(text);message.add_alternative(html, subtype='html')
    try:
        with smtplib.SMTP(settings.smtp_host, int(settings.smtp_port), timeout=20) as smtp:
            if settings.smtp_use_tls:smtp.starttls()
            if settings.smtp_username:smtp.login(settings.smtp_username, settings.smtp_password or '')
            smtp.send_message(message)
        return 'sent_smtp'
    except smtplib.SMTPResponseException:
        return 'rejected_smtp'
    except Exception:
        return 'unknown_smtp'
