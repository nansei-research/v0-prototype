# Backend setup (Google Sheet + Apps Script)

One-time, about 20 minutes. Everything is done in your own Google account. Nothing here goes in the GitHub repo.

## 1. Create the Sheet and Drive folder
1. Go to sheets.google.com, create a blank spreadsheet, name it "Nansei pilot logs".
2. In Google Drive create a folder "Nansei pilot photos". Open it and copy the folder id from the address bar (the text after `/folders/`).

## 2. Add the code
1. In the Sheet: Extensions, then Apps Script.
2. Delete the sample code, paste the whole of `backend/Code.gs`, click Save.
3. Left menu, Project Settings (gear), scroll to **Script Properties**, Add property, three times:
   - `TEAM_KEY` : a long secret you invent (the team view asks for it)
   - `PHOTO_FOLDER_ID` : the folder id from step 1
   - `PHOTO_LINK_SHARING` : `false` (people with access to the folder can open photos). Use `true` only if photo links must open for anyone with the link.

## 3. Create the tabs
1. In the editor choose the function `setup` in the dropdown, click Run.
2. Google asks for permission: Review permissions, choose your account, "Advanced", "Go to project (unsafe)", Allow. (It says unsafe because the script is yours and unreviewed by Google. Needed for Sheets and Drive.)
3. Check the Sheet now has tabs `Logs` and `Users` with headers.

## 4. Deploy as web app
1. Deploy, New deployment, gear icon, Web app.
2. Execute as: **Me**. Who has access: **Anyone**. Deploy.
3. Copy the Web app URL (ends in `/exec`).
4. Put it in `prototype/js/config.js` as `APPS_SCRIPT_URL`. (The URL is not secret-grade, but anyone with it can write rows, so the key for reading data is TEAM_KEY.)

## 5. Add pilot users
In the `Users` tab, one row per farmer: `phone` (10 digits, no +91), `user_id` (for example `u_01`), `farm_id` (for example `demo01`), `name`, `role` (`farmer`), `active` (`true`). Real phone numbers live only here, never in the repo.
Tester logins: put `all` (every farm except the demo farm) or a list such as `f01,f03` in `farm_id`, and give each tester their own `user_id` such as `u_test1`. The app then shows a farm list at the top. No redeploy needed.

## 6. Test with curl
Replace `URL` with your `/exec` URL and `KEY` with your TEAM_KEY. Use `-L` so curl follows Google's redirect.

```
# log a row (text/plain body)
curl -L -X POST -H 'Content-Type: text/plain;charset=utf-8' \
  -d '{"type":"log","row":{"event_id":"t1","ts":"2026-12-18T10:00:00Z","user_id":"u_01","farm_id":"demo01","screen":"water","action":"moisture_answer","answer":"right"}}' "URL"

# same again: should return "duplicate":true and add no new row
# team-only actions (team_reply, field_check) need the team key at the top level of the body
curl -L -X POST -H 'Content-Type: text/plain;charset=utf-8' \
  -d '{"type":"log","key":"KEY","row":{"event_id":"t3","ts":"2026-12-18T10:02:00Z","user_id":"u_01","farm_id":"demo01","screen":"team","action":"team_reply","note":"test reply"}}' "URL"
# same without the key (or with a wrong one): expect {"ok":false,"error":"forbidden"}
curl -L -X POST -H 'Content-Type: text/plain;charset=utf-8' \
  -d '{"type":"log","row":{"event_id":"t4","ts":"2026-12-18T10:03:00Z","user_id":"u_01","farm_id":"demo01","screen":"team","action":"team_reply","note":"no key"}}' "URL"
# login
curl -L "URL?type=login&phone=9876543210"
# team rows
curl -L "URL?type=rows&key=KEY&farm_id=demo01"
# farmer updates
curl -L "URL?type=updates&user_id=u_01&farm_id=demo01"
# photo (tiny test; base64 of the word "hello")
curl -L -X POST -H 'Content-Type: text/plain;charset=utf-8' \
  -d '{"type":"photo","row":{"event_id":"t2","ts":"2026-12-18T10:05:00Z","user_id":"u_01","farm_id":"demo01","action":"photo","answer":"moisture"},"filename":"a.jpg","mime":"image/jpeg","base64":"aGVsbG8="}' "URL"
```
Expected: `{"ok":true,...}` for posts, a new row in `Logs`, a file in the Drive folder. A team action without the right key, and a wrong key on `rows`, give `{"ok":false,"error":"forbidden"}`.

## 7. Changing the code later (URL stays the same)
After editing the code: Deploy, **Manage deployments**, pencil (edit) icon on the existing deployment, Version: **New version**, Deploy. Do not use "New deployment" (it creates a different URL). Property changes take effect without redeploying.

## Notes
- **CORS:** the app sends `fetch` POSTs with `Content-Type: text/plain` and no custom headers, so the browser does no preflight. Apps Script answers with a redirect to script.googleusercontent.com, which `fetch` follows. Do not add custom headers or switch to `application/json`.
- **Light gate only:** login checks the phone is in `Users`; no SMS OTP is sent (the app shows a demo OTP). The web-app URL is public: anyone with it can post rows. Reading rows (`type=rows`) and posting `team_reply` / `field_check` rows need the team key (`key` at the top level of the POST body); other actions do not. Good enough for a small pilot, not for sensitive data.
- **Limits:** Apps Script has daily quotas (calls, Drive writes) and a ~6 minute run limit per call; photos over ~8 MB are refused. Fine for a few farmers.
- **Photos:** private by default. Team members need access to the Drive folder to open `photo_url` links.
- **Local testing without Google:** `python3 backend/mock_server.py --port 8810`, set `APPS_SCRIPT_URL` to `http://127.0.0.1:8810/exec`, demo login `9999999999`, team key `dev-key` (or env `TEAM_KEY`).


## 21 Dec: password login (redeploy needed)
1. Paste the new `Code.gs`, run `setup()` once: it adds the `password` header (Users, column G) and `reporter` (Logs, column O) without touching data.
2. Type a password for each pilot user in Users column G. Blank = that number cannot log in.
3. Deploy → Manage deployments → edit → New version (keeps the same URL).
Until this is done the app shows "The server is being updated" at login.

## 31 Dec: changed answers overwrite the old row (redeploy needed)
1. Paste the new `Code.gs` over the old code and Save. No need to run `setup()`.
2. Deploy → Manage deployments → edit → New version (keeps the same URL).
Until this is done a changed answer still adds a row. Extra rows already in the Sheet are left alone.

## 21 Dec: live thresholds
The same redeploy adds `type=settings`. Team view → Settings tab changes the thresholds for every farmer (team key needed).
They are stored in the Script Property `APP_SETTINGS` (no new sheet column); each save also adds a `settings_change` row to Logs with the old and new values.
