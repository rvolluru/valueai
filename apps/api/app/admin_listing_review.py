"""Admin review from saved Gemini assessments; no OCR/value-based authenticity rule."""
import math
import re


def _strings(value):
    return [s.strip() for s in value if isinstance(s, str) and s.strip()] if isinstance(value, list) else []


def _confidence(value):
    try:
        number = float(value)
        return number if math.isfinite(number) and 0 <= number <= 1 else None
    except (ValueError, TypeError):
        return None


def gemini_review(listing):
    analysis = listing.get('analysis') or {}
    profile = analysis.get('item_profile') if isinstance(analysis, dict) else None
    profile = profile if isinstance(profile, dict) else {}
    workflow = profile.get('_workflow') or {}
    workflow = workflow if isinstance(workflow, dict) else {}
    hybrid = workflow.get('hybrid') or {}
    hybrid = hybrid if isinstance(hybrid, dict) else {}
    source = str(hybrid.get('identification_provider') or profile.get('_identity_origin') or profile.get('_provider') or '').lower()
    is_gemini = source in {'gemini', 'hybrid', 'gemini_openai', 'gemini_openai_valuation'}
    auth = profile.get('authenticity_screen') if is_gemini else None
    auth = auth if isinstance(auth, dict) else {}
    visual = profile.get('visual_condition_assessment') if is_gemini else None
    visual = visual if isinstance(visual, dict) else {}
    verdict = str(auth.get('verdict') or '').strip().lower()
    if verdict not in {'likely_authentic', 'likely_counterfeit', 'inconclusive', 'fail', 'failed', 'suspicious', 'high_risk'}:
        verdict = 'not_assessed'
    return dict(provider='gemini' if is_gemini else None, verdict=verdict,
                confidence=_confidence(auth.get('confidence')), reasons=_strings(auth.get('reasons')),
                required_checks=_strings(auth.get('required_checks')),
                declared_condition=str(listing.get('condition') or ''),
                wear_level=str(visual.get('wear_level') or 'unclear').lower(),
                pricing_tier=str(visual.get('pricing_tier') or 'unclear').lower(),
                condition_confidence=_confidence(visual.get('confidence')),
                condition_evidence=_strings(visual.get('evidence')))


def gemini_review_flags(listing):
    review = gemini_review(listing)
    flags = []
    verdict = review['verdict']
    reasons = review['reasons']
    checks = review['required_checks']
    evidence = '; '.join(reasons + [f'Check: {item}' for item in checks])
    if verdict in {'likely_counterfeit', 'fail', 'failed', 'suspicious', 'high_risk'}:
        flags.append(dict(code=f'authenticity_{verdict}', severity='high',
            title='Gemini authenticity assessment needs review',
            description=f"Gemini returned {verdict.replace('_', ' ')}. This is an AI screening assessment, not definitive authentication.",
            evidence=evidence or 'No supporting reasons were included in the saved response.'))
    elif verdict == 'inconclusive' and (reasons or checks):
        flags.append(dict(code='authenticity_inconclusive', severity='medium',
            title='Gemini could not determine authenticity',
            description='Review Gemini’s stated uncertainties and recommended checks. An inconclusive result does not mean counterfeit.',
            evidence=evidence))
    declared = re.sub(r'[^a-z]', '', review['declared_condition'].lower())
    wear, tier = review['wear_level'], review['pricing_tier']
    confidence = review['condition_confidence']
    # Like New permits minimal wear. Pristine appearance does not prove unused or
    # attached tags; missing box/tag visibility never creates a discrepancy.
    conflict = (declared in {'new', 'newwithtags', 'nwt'} and
                (wear in {'minimal', 'visible', 'heavy'} or tier in {'excellent', 'pre_owned', 'worn'})) or (
                declared == 'likenew' and (wear in {'visible', 'heavy'} or tier == 'worn'))
    if conflict and confidence is not None and confidence >= .55:
        flags.append(dict(code='condition_discrepancy', severity='high' if wear == 'heavy' or tier == 'worn' else 'medium',
            title='User condition differs from Gemini’s visual assessment',
            description=f"User selected {review['declared_condition']}. Gemini reports {wear.replace('_', ' ')} wear and a {tier.replace('_', ' ')} condition tier (confidence {confidence:.0%}). Review before changing the listing.",
            evidence='; '.join(review['condition_evidence']) or 'No supporting visual details were included in the saved response.'))
    return flags
