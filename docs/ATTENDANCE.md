# Attendance: check-in at the office and in the field

## What staff do each morning

Open **Check in** (`/reception-qr` in the browser, or Check in the SWK OS app).

1. **At the office:** connect to the office Wi-Fi and press **Check in at the office**, or scan the reception code. No photo is needed.
   **Starting outside:** choose **Outside the office** and take the photo. The front camera opens and asks for a hand sign that changes every time ("two fingers", "an open hand"). The photo is good for 5 minutes and for one sign-in. Then give the reason, and the building and area. Location must be on.
2. Done. An office check-in counts at once. A field sign-in counts when the Manager, the Admin or the Owner approves it.

Always check in the same way, best in the app: the app and the browser on the same phone count as two phones, and a browser whose data was cleared counts as a new one. Each change waits for one approval.

## Live location and field visits

- **From the field sign-in on:** the person is on the live map (**Team on the map**, `/field-live`) at once, before anybody approves the sign-in. The Owner and the Admin get one message. The Manager sees the map, too.
- **A visit** (**Field visit** in the app, **Site visit** on the website): the Owner and the Admin get a message with the purpose and the place, and see it live. When the visit ends, live location goes on for the field day.
- **It ends** at the check-out (also a visit left open), when the person checks in at the office, when the sign-in is refused, or by itself at 21:00. Points that a phone still sends after that are not kept.
- **After an office check-in** live location is on only during a visit.
- **In the app (build 60 and later):** after a field sign-in the Field visit screen shows "Your live location is on". Tap **End visit** there, then start the visit. The start form stays for 5 minutes; without a new visit the screen goes back to the field day. The phone does not share between that tap and the start, so the map shows the last place and its time.
- **In the app (build 65 and later):** the phone sends its place about every 2 minutes, also while the person stands still and between two visits. Opening the app starts sharing again if the phone had stopped it. After the check-out the phone stops by itself.
- **On the website** a browser shares the place only while the Site visit page is open. After a sign-in on the website, open Field visit once in the app: from then on the phone shares it in the background.
- **A phone that went quiet:** after 15 minutes without a new place the map shows the person in grey with **NOT SENDING** and how long. Tap the name for the likely reason. The map also shows the app build of the phone: builds before 60 send the place only while their Site visits screen is open. Before build 65 a phone of somebody who stands still sends nothing either, so ask before you conclude that somebody switched it off. If a phone stops in the pocket, set battery for SWK OS to **Unrestricted** in the phone's settings.
- **SOS** in the app and on the website reaches the Owner, the Admin and the Manager with the last place.

Times are Dubai time. 10:05 is the limit for "on time". There is no check-out without a check-in.

## What stops cheating

| Trick | What the OS does |
| --- | --- |
| A colleague checks in for somebody | One phone per person; one phone checks in one person per day. In the field also a photo with a new hand sign each time, shown next to the profile photo. At the office there is no photo, so a colleague who holds the person's own unlocked phone there can check them in |
| An old photo, or one from the gallery (field) | Only the live camera. A photo works once, and only with the sign asked for now |
| Somebody else's phone, or a second phone | The first phone registers itself. Any other phone waits for approval, and then replaces the old one |
| Check-in from home with the office page | The request must come from an accepted office Wi-Fi. Mobile data is refused |
| VPN or remote access to the office Wi-Fi | The location goes along. No location, or a place far from the office: the check-in waits for approval |
| Fake GPS app | Android reports it. The check-in is refused and the Manager is told |
| "I am with a client" from home | Reason, building, live GPS and photo. The reviewer sees the area name, the distance, the map, the viewings booked for that day, and warnings: same spot as on other days, far from the building named, impossible travel |
| Writing your own attendance by hand | Refused for everybody except the Owner and the Admin |
| Approving your own check-in | Refused. The Owner or the Admin decides about the Manager |

No software can stop every trick: a phone that was opened with special tools ("rooted") can invent a GPS place without Android reporting it. That is why a field sign-in always needs a person to look at the photo and the map.

Check-in photos are deleted after 90 days.

## Check-ins page (Owner, Admin, Manager)

**Check-ins today** (`/check-ins`):

- **Waiting for approval:** field sign-ins, odd office check-ins and new phones. **Approve**, **Approve, the time was agreed** (not late), or **Do not accept** with a reason that the person reads.
- **Checked in:** everyone who checked in that day, with the photo of a field sign-in. A check-in can still be refused afterwards.
- **Registered phones:** block a lost phone.
- **Office Wi-Fi:** only the Owner and the Admin.

## Office Wi-Fi (Owner and Admin)

On the Check-ins page, in Settings under **Office Wi-Fi**, and in the app on the Check in screen:

- **Use this Wi-Fi as the check-in point:** stand in the office, connect to the Wi-Fi, mobile data off, press the button. The old Wi-Fi stops working for check-in.
- **Add as a second Wi-Fi:** both work.
- **Suggested:** when the building changes the Wi-Fi, the first refused check-ins show up here with the names and the distance from the office. The Owner and the Admin get a message. One tap accepts it. The time of the first try counts, so nobody is late because of the change.
- **Remove** a Wi-Fi, or save the place of the office after a move.

The Owner and the Admin are told about each other's changes. The Manager cannot change the Wi-Fi. Until one is chosen nobody can check in at the office.

The OS recognises the Wi-Fi by the internet address the office has on it, not by its name: a name can be copied by any phone hotspot, the address cannot. On the live server `BEHIND_CLOUDFLARE=true` and `TRUST_PROXY=true` must be set in `.env`, or every phone looks the same to it.

## Reception code

- The code screen is `/reception-display`. It opens for the Owner, the Admin and the Manager, on the office Wi-Fi only.
- **Fixed mode (default):** one code for a printed poster. **Rotating mode:** a new code every 20 seconds for a screen.
- **Regenerate** makes every printed code useless. Use it after a leak, then print again.
- The code holds `https://os.swk.properties/reception-qr#c=<code>`. Do not commit a printed poster or the code to the repository.

## Reports

A 09:30 briefing and a 10:30 attendance report (on time, late, waiting for approval, absent) go to the Owner by WhatsApp when WhatsApp is connected. Three late arrivals in seven days raise an alert.
