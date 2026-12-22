"""Current-build iOS critical journeys; produces native evidence, never a UI mock."""
import os
from pathlib import Path
import pytest
from appium.webdriver.common.appiumby import AppiumBy
from selenium.webdriver.support.ui import WebDriverWait
from test_create_listing import run_listing_flow


def test_ios_listing_profile_payments_and_trade_navigation():
    assert os.environ.get('JOUFT_TEST_PLATFORM','').lower()=='ios'
    assert os.environ.get('JOUFT_TEST_TARGET')=='staging'
    def after_save(driver):
        folder=Path(os.environ.get('DEVICEFARM_LOG_DIR','output/devicefarm'))/'ios-critical'
        folder.mkdir(parents=True,exist_ok=True)
        def tap(label):
            def find(_):
                for name in (label,label.upper()):
                    for e in driver.find_elements(AppiumBy.ACCESSIBILITY_ID,name):
                        if e.is_displayed() and e.is_enabled():return e
                return False
            WebDriverWait(driver,30).until(find).click()
        tap('Profile');tap('Account')
        fields=driver.find_elements(AppiumBy.CLASS_NAME,'XCUIElementTypeTextField')
        assert fields,'Account must expose editable fields'
        first=fields[0];previous=first.get_attribute('value')
        first.click();first.send_keys('a')
        assert driver.is_keyboard_shown(),'Native text entry must open the software keyboard'
        driver.save_screenshot(str(folder/'account-keyboard.png'))
        # Restore the unsaved field before navigating. Never persist fixture edits.
        first.clear();first.send_keys(previous)
        try:driver.hide_keyboard()
        except Exception:
            tap('Done')
        tap('Payments');tap('Transactions')
        WebDriverWait(driver,30).until(lambda _: 'Transactions' in driver.page_source)
        driver.save_screenshot(str(folder/'transactions.png'))
        tap('Payment Methods')
        WebDriverWait(driver,30).until(lambda _: 'Add Payment Method' in driver.page_source or 'ADD PAYMENT METHOD' in driver.page_source)
        tap('Trades')
        assert 'Reload Status' not in driver.page_source and 'RELOAD LABEL STATUS' not in driver.page_source
        driver.save_screenshot(str(folder/'trades.png'))
        tap('My Closet')
    # Existing flow verifies actual analysis/mannequin results and saves one disposable listing.
    run_listing_flow(after_save=after_save)
