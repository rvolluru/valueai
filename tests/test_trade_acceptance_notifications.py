"""Exercise the acceptance producer and durable in-app/push delivery together."""
import pytest
from fastapi import HTTPException
from app.auth import AuthPrincipal
from app.schemas import OfferActionRequest, ShippingAddress
from test_shipping_purchase_flow import flow


def test_final_requester_acceptance_notifies_counterparty_once(flow,monkeypatch):
    main,db,settings,offer,postage=flow
    offer.update(status='proposed',target_listing_id='target',offered_listing_ids=['source'],created_at='now',updated_at='now')
    def accept(**kwargs):
        # Return a new row, as the real database does; keep the pre-transition snapshot.
        return {**offer,'status':'accepted','accepted_by_from':True,'accepted_by_to':True}
    monkeypatch.setattr(db,'finalize_trade_offer_acceptance',accept)
    monkeypatch.setattr(main,'_subject_has_complete_shipping_address',lambda *args:True)
    monkeypatch.setattr(main,'_require_subscription_entitlement',lambda *args:None)
    monkeypatch.setattr(main,'_profile_subject_first_name',lambda *args:'Rajesh')
    pushes=[]
    monkeypatch.setattr(main,'_send_expo_push_notification',lambda **kwargs:pushes.append(kwargs['notification']) or 'sent_test')
    request=OfferActionRequest(status='accepted',selected_offered_listing_id='source',receive_address=ShippingAddress(full_name='Member',address_line1='123 Main',city='Austin',state='TX',postal_code='78701',country='US'))
    principal=AuthPrincipal('clerk','sender',{})
    result=main.action_offer('trade',request,principal,db,settings)
    assert result.status=='accepted'
    notices=db.list_user_notifications('recipient')
    assert len(notices)==1
    assert notices[0]['type']=='trade-offer-accepted'
    assert notices[0]['entity_id']=='trade' and notices[0]['action_tab']=='inbox'
    assert notices[0]['actor_subject']=='sender'
    assert notices[0]['title']=='Trade confirmed'
    assert db.list_user_notifications('sender')==[]
    assert len(pushes)==1 and pushes[0]['owner_subject']=='recipient'
    # Repeated acceptance must not create a second notification or buy postage.
    offer['status']='accepted'
    with pytest.raises(HTTPException):main.action_offer('trade',request,principal,db,settings)
    assert len(db.list_user_notifications('recipient'))==1 and len(pushes)==1
    assert not postage


def test_exchange_selection_still_notifies_original_requester(flow,monkeypatch):
    main,db,settings,offer,postage=flow
    offer.update(status='requested',target_listing_id='target',created_at='now',updated_at='now')
    monkeypatch.setattr(db,'get_listing_by_id',lambda identifier:{'listing_id':identifier,'status':'Active','owner_subject':'sender' if identifier=='source' else 'recipient','estimated_value':100,'title':'Item'})
    monkeypatch.setattr(db,'set_trade_offer_proposal',lambda **kwargs:{**offer,'status':'proposed'})
    monkeypatch.setattr(main,'_profile_primary_shipping_address_for_offer',lambda *args:{})
    monkeypatch.setattr(main,'_profile_subject_first_name',lambda *args:'Member')
    monkeypatch.setattr(main,'_send_expo_push_notification',lambda **kwargs:'skipped_test')
    result=main.action_offer('trade',OfferActionRequest(status='proposed',proposed_listing_ids=['source']),AuthPrincipal('clerk','recipient',{}),db,settings)
    assert result.status=='proposed'
    notices=db.list_user_notifications('sender')
    assert len(notices)==1 and notices[0]['type']=='trade-proposal-received'
    assert db.list_user_notifications('recipient')==[] and not postage
