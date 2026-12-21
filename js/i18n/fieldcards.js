// Strings for the 21 Dec changes: password login + who are you, 4-day watering log, plot cards, three crop maps.
// Tamil is machine-drafted and needs a native speaker's review.
import { register } from './index.js';

register({
  en: {
    // walkthrough 21 Dec: shortest possible wording
    fc_trend: 'Last 30 days', fc_ans_about_right: 'About right', fc_ans_somewhat_wrong: 'Somewhat wrong <30%', fc_ans_very_wrong: 'Very wrong 30%+',
    fc_phrase_green: 'Least green part outlined', fc_phrase_yellow: 'Most yellow part outlined', fc_phrase_leaf: 'Most stressed part outlined',
    fc_outlined_green: 'Outlined: least green in each plot', fc_outlined_yellow: 'Outlined: most yellow in each plot', fc_outlined_leaf: 'Outlined: most stressed in each plot',
    fc_tap_low_green: 'least green part', fc_tap_low_yellow: 'most yellow part', fc_tap_low_leaf: 'most stressed part',
    fc_no_low: 'Even, nothing outlined', fc_young_plot: 'Too early to check', fc_go_question: 'Answer for this plot',
    fc_h_lt2: '<2 h', fc_h_2to4: '2–4 h', fc_h_gt4: '4+ h', fc_h_lt2_long: 'Under 2 hours', fc_h_2to4_long: '2 to 4 hours', fc_h_gt4_long: '4 hours or more',

    fc_login_sub: 'Log in with your mobile number and password.', fc_password: 'Password', fc_pw_needed: 'Please type your password.',
    fc_demo_hint: 'Demo mode: use {phone} and password {password}.', fc_wrong: 'Wrong number or password.',
    fc_locked: 'Too many wrong tries. Please wait 15 minutes.', fc_server_old: 'The server is being updated. Please try again later.',
    fc_who_title: 'Who are you?', fc_who_sub: 'So we know who sent each answer.', fc_owner: 'Owner', fc_caretaker: 'Caretaker',
    fc_role_needed: 'Please choose Owner or Caretaker.', fc_continue: 'Continue',

    fc_log_title: 'Watering, last 4 days', fc_plots: 'Plots', fc_hours_q: 'Hours of water',
    fc_today: 'Today', fc_yesterday: 'Yesterday',
    fc_dow_0: 'Sunday', fc_dow_1: 'Monday', fc_dow_2: 'Tuesday', fc_dow_3: 'Wednesday', fc_dow_4: 'Thursday', fc_dow_5: 'Friday', fc_dow_6: 'Saturday',
    fc_not_sure: 'Not sure', fc_h_none: 'No', fc_h_lt1: '<1', fc_h_1: '1', fc_h_2: '2', fc_h_3: '3', fc_h_4plus: '4+',
    fc_h_none_long: 'No water', fc_h_lt1_long: 'Under 1 hour', fc_h_1_long: '1 hour', fc_h_2_long: '2 hours', fc_h_3_long: '3 hours', fc_h_4plus_long: '4 hours or more',
    fc_hours_hint: '', fc_same_all: 'Save the same for all plots', fc_pick_each: 'Please choose one for each day.',
    fc_saved_plot: 'Saved. Next plot.', fc_edit: 'Change an answer',
    fc_unsure_caretaker: 'For the "Not sure" days, your caretaker can log in and fill them in.',
    fc_unsure_owner: 'For the "Not sure" days, the owner can log in and fill them in.',

    fc_tap_plot: 'Tap a plot to check it.', fc_this_plot: 'This plot: {value}', fc_look_right: 'Looks right?',
    fc_badge_q_one: '1 question', fc_badge_q_many: '{n} questions',

    fc_maps: 'Maps', fc_map_green: 'Greenness', fc_map_yellow: 'Yellowing', fc_map_leaf: 'Plant water stress',
    fc_green_low: 'Less green', fc_green_high: 'Greener', fc_yellow_low: 'Yellower', fc_yellow_high: 'Deeper green',
    fc_leaf_low: 'Low stress', fc_leaf_high: 'High stress',
    fc_outlined: 'Outlined: a patch that stands out', fc_map_missing: 'This map is not available for this picture.',
    fc_no_patch: 'No patch stands out on this map.',
    fc_patch_green: 'The outlined patch looks less green than the rest of your farm.',
    fc_patch_yellow: 'The outlined patch looks more yellow than the rest of your farm.',
    fc_patch_leaf: 'The outlined patch looks drier in the leaves than the rest of your farm.',
    fc_patch_q: 'How does it look to you?',
    fc_green_weaker: 'Less green', fc_green_stronger: 'Greener', fc_yellow_weaker: 'More yellow', fc_yellow_stronger: 'Less yellow',
    fc_leaf_weaker: 'Drier, wilting', fc_leaf_stronger: 'Fresher',
    fc_patch_tap_green: 'This patch looks less green than most of your farm.', fc_patch_tap_yellow: 'This patch looks more yellow than most of your farm.',
    fc_patch_tap_leaf: 'This patch looks drier in the leaves than most of your farm.',
    fc_spot_green_less: 'less green than most', fc_spot_green_avg: 'about average', fc_spot_green_more: 'greener than most',
    fc_spot_yellow_less: 'more yellow than most', fc_spot_yellow_avg: 'about average', fc_spot_yellow_more: 'less yellow than most',
    fc_spot_leaf_less: 'more stressed than most', fc_spot_leaf_avg: 'about average', fc_spot_leaf_more: 'less stressed than most',
    fc_young_green: 'Crop is still small, so we can\'t compare parts of this plot yet. We\'ll start around {date}.',
    fc_young_other: 'Too early for this map in this plot. We\'ll start once the crop covers the ground.',
    fc_emerge_q: 'This plot doesn\'t seem to have greened up yet. Has the crop come up?',
    fc_emerge_even: 'Yes, evenly', fc_emerge_patchy: 'Patchy', fc_emerge_not_yet: 'Not yet',
    fc_green_trend: 'Greenness, last weeks', fc_green_y: 'Greenness',

    fc_upd_unsure: '{zone}, {date}: not sure', fc_upd_none: '{zone}, {date}: no water', fc_upd_hours: '{zone}, {date}: {hours}',
    fc_upd_patch: '{map}: you said {answer}', fc_upd_emerge: '{zone}: crop came up? {answer}', fc_upd_moist_yn: '{zone}: soil reading looked right? {answer}'
  },
  ta: {
    fc_trend: 'கடந்த 30 நாட்கள்', fc_ans_about_right: 'சரி', fc_ans_somewhat_wrong: 'சற்று தவறு <30%', fc_ans_very_wrong: 'மிகத் தவறு 30%+',
    fc_phrase_green: 'பசுமை குறைந்த பகுதி கோடிட்டது', fc_phrase_yellow: 'அதிக மஞ்சள் பகுதி கோடிட்டது', fc_phrase_leaf: 'அதிக அழுத்தப் பகுதி கோடிட்டது',
    fc_outlined_green: 'கோடிட்டது: ஒவ்வொரு நிலத்திலும் பசுமை குறைந்தது', fc_outlined_yellow: 'கோடிட்டது: ஒவ்வொரு நிலத்திலும் அதிக மஞ்சள்', fc_outlined_leaf: 'கோடிட்டது: ஒவ்வொரு நிலத்திலும் அதிக அழுத்தம்',
    fc_tap_low_green: 'பசுமை குறைந்த பகுதி', fc_tap_low_yellow: 'அதிக மஞ்சள் பகுதி', fc_tap_low_leaf: 'அதிக அழுத்தப் பகுதி',
    fc_no_low: 'சீராக உள்ளது', fc_young_plot: 'பார்க்க இன்னும் சீக்கிரம்', fc_go_question: 'இந்த நிலத்துக்குப் பதில்',
    fc_h_lt2: '<2 மணி', fc_h_2to4: '2–4 மணி', fc_h_gt4: '4+ மணி', fc_h_lt2_long: '2 மணிக்குள்', fc_h_2to4_long: '2 முதல் 4 மணி', fc_h_gt4_long: '4 மணி அல்லது அதற்கு மேல்',

    fc_login_sub: 'உங்கள் மொபைல் எண் மற்றும் கடவுச்சொல்லுடன் உள்நுழையுங்கள்.', fc_password: 'கடவுச்சொல்', fc_pw_needed: 'கடவுச்சொல்லை உள்ளிடுங்கள்.',
    fc_demo_hint: 'டெமோ: {phone} மற்றும் கடவுச்சொல் {password} பயன்படுத்துங்கள்.', fc_wrong: 'எண் அல்லது கடவுச்சொல் தவறு.',
    fc_locked: 'பல முறை தவறாக முயன்றீர்கள். 15 நிமிடம் காத்திருங்கள்.', fc_server_old: 'சர்வர் புதுப்பிக்கப்படுகிறது. பிறகு முயலுங்கள்.',
    fc_who_title: 'நீங்கள் யார்?', fc_who_sub: 'ஒவ்வொரு பதிலையும் யார் அனுப்பினார் என்று தெரிந்துகொள்ள.', fc_owner: 'உரிமையாளர்', fc_caretaker: 'பராமரிப்பாளர்',
    fc_role_needed: 'உரிமையாளர் அல்லது பராமரிப்பாளரைத் தேர்ந்தெடுங்கள்.', fc_continue: 'தொடர்க',

    fc_log_title: 'நீர்ப்பாசனம், கடந்த 4 நாட்கள்', fc_plots: 'நிலப்பகுதிகள்', fc_hours_q: 'நீர் பாய்ச்சிய நேரம்',
    fc_today: 'இன்று', fc_yesterday: 'நேற்று',
    fc_dow_0: 'ஞாயிறு', fc_dow_1: 'திங்கள்', fc_dow_2: 'செவ்வாய்', fc_dow_3: 'புதன்', fc_dow_4: 'வியாழன்', fc_dow_5: 'வெள்ளி', fc_dow_6: 'சனி',
    fc_not_sure: 'தெரியவில்லை', fc_h_none: 'இல்லை', fc_h_lt1: '<1', fc_h_1: '1', fc_h_2: '2', fc_h_3: '3', fc_h_4plus: '4+',
    fc_h_none_long: 'நீர் இல்லை', fc_h_lt1_long: '1 மணிக்குள்', fc_h_1_long: '1 மணி', fc_h_2_long: '2 மணி', fc_h_3_long: '3 மணி', fc_h_4plus_long: '4 மணி அல்லது அதற்கு மேல்',
    fc_hours_hint: '', fc_same_all: 'எல்லா நிலப்பகுதிகளுக்கும் இதையே சேமி', fc_pick_each: 'ஒவ்வொரு நாளுக்கும் ஒன்றைத் தேர்ந்தெடுங்கள்.',
    fc_saved_plot: 'சேமித்தோம். அடுத்த நிலப்பகுதி.', fc_edit: 'பதிலை மாற்று',
    fc_unsure_caretaker: '"தெரியவில்லை" நாட்களை உங்கள் பராமரிப்பாளர் உள்நுழைந்து நிரப்பலாம்.',
    fc_unsure_owner: '"தெரியவில்லை" நாட்களை உரிமையாளர் உள்நுழைந்து நிரப்பலாம்.',

    fc_tap_plot: 'சரிபார்க்க ஒரு நிலப்பகுதியைத் தொடுங்கள்.', fc_this_plot: 'இந்த நிலப்பகுதி: {value}', fc_look_right: 'சரியா?',
    fc_badge_q_one: '1 கேள்வி', fc_badge_q_many: '{n} கேள்விகள்',

    fc_maps: 'வரைபடங்கள்', fc_map_green: 'பசுமை', fc_map_yellow: 'மஞ்சள் நிறம்', fc_map_leaf: 'பயிர் நீர் அழுத்தம்',
    fc_green_low: 'பசுமை குறைவு', fc_green_high: 'அதிக பசுமை', fc_yellow_low: 'அதிக மஞ்சள்', fc_yellow_high: 'அடர் பச்சை',
    fc_leaf_low: 'குறைந்த அழுத்தம்', fc_leaf_high: 'அதிக அழுத்தம்',
    fc_outlined: 'கோடிட்டது: தனித்துத் தெரியும் பகுதி', fc_map_missing: 'இந்தப் படத்துக்கு இந்த வரைபடம் இல்லை.',
    fc_no_patch: 'இந்த வரைபடத்தில் தனித்துத் தெரியும் பகுதி இல்லை.',
    fc_patch_green: 'கோடிட்ட பகுதி பண்ணையின் மற்ற இடங்களை விடப் பசுமை குறைவாகத் தெரிகிறது.',
    fc_patch_yellow: 'கோடிட்ட பகுதி பண்ணையின் மற்ற இடங்களை விட அதிக மஞ்சளாகத் தெரிகிறது.',
    fc_patch_leaf: 'கோடிட்ட பகுதியின் இலைகள் பண்ணையின் மற்ற இடங்களை விட வறண்டு தெரிகின்றன.',
    fc_patch_q: 'உங்களுக்கு எப்படித் தெரிகிறது?',
    fc_green_weaker: 'பசுமை குறைவு', fc_green_stronger: 'அதிக பசுமை', fc_yellow_weaker: 'அதிக மஞ்சள்', fc_yellow_stronger: 'மஞ்சள் குறைவு',
    fc_leaf_weaker: 'வறண்டு, வாடியது', fc_leaf_stronger: 'செழிப்பாக',
    fc_patch_tap_green: 'இந்தப் பகுதி பண்ணையின் பெரும்பாலான இடங்களை விடப் பசுமை குறைவாகத் தெரிகிறது.', fc_patch_tap_yellow: 'இந்தப் பகுதி பண்ணையின் பெரும்பாலான இடங்களை விட அதிக மஞ்சளாகத் தெரிகிறது.',
    fc_patch_tap_leaf: 'இந்தப் பகுதியின் இலைகள் பண்ணையின் பெரும்பாலான இடங்களை விட வறண்டு தெரிகின்றன.',
    fc_spot_green_less: 'பெரும்பாலானவற்றை விடப் பசுமை குறைவு', fc_spot_green_avg: 'சராசரி', fc_spot_green_more: 'பெரும்பாலானவற்றை விட அதிக பசுமை',
    fc_spot_yellow_less: 'பெரும்பாலானவற்றை விட அதிக மஞ்சள்', fc_spot_yellow_avg: 'சராசரி', fc_spot_yellow_more: 'பெரும்பாலானவற்றை விட மஞ்சள் குறைவு',
    fc_spot_leaf_less: 'பெரும்பாலானவற்றை விட அதிக அழுத்தம்', fc_spot_leaf_avg: 'சராசரி', fc_spot_leaf_more: 'பெரும்பாலானவற்றை விட குறைந்த அழுத்தம்',
    fc_young_green: 'பயிர் இன்னும் சிறியது, அதனால் இந்த நிலப்பகுதியின் பகுதிகளை இன்னும் ஒப்பிட முடியாது. சுமார் {date} முதல் தொடங்குவோம்.',
    fc_young_other: 'இந்த நிலப்பகுதிக்கு இந்த வரைபடம் இன்னும் சீக்கிரம். பயிர் நிலத்தை மூடியதும் தொடங்குவோம்.',
    fc_emerge_q: 'இந்த நிலப்பகுதி இன்னும் பசுமையாகவில்லை போல் தெரிகிறது. பயிர் முளைத்ததா?',
    fc_emerge_even: 'ஆம், சீராக', fc_emerge_patchy: 'இடையிடையே', fc_emerge_not_yet: 'இன்னும் இல்லை',
    fc_green_trend: 'பசுமை, கடந்த வாரங்கள்', fc_green_y: 'பசுமை',

    fc_upd_unsure: '{zone}, {date}: தெரியவில்லை', fc_upd_none: '{zone}, {date}: நீர் இல்லை', fc_upd_hours: '{zone}, {date}: {hours}',
    fc_upd_patch: '{map}: நீங்கள் சொன்னது {answer}', fc_upd_emerge: '{zone}: பயிர் முளைத்ததா? {answer}', fc_upd_moist_yn: '{zone}: மண் அளவீடு சரியாகத் தெரிந்ததா? {answer}'
  }
});
