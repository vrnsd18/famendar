# Famendar

**Turn the old iPad in your drawer into a shared family calendar for the fridge.**

**Also runs on iPhone, Android phones and tablets, Mac and Windows.**

Your family's Google Calendars, groceries, notes and weather share one screen that everyone at home can read and change.
There's no subscription and no home server.
It runs in your own free Cloudflare account.

![Famendar at night on an iPad](docs/night.png)

**[Try the demo](https://vrnsd18.github.io/famendar/)** with a made-up family. Nothing is saved.

## What it does

- Shows a month calendar for up to six people, each with a color.
- Opens any day hour by hour when you tap it, with a column for each person, so you can see who's free at 4.
- Adds one-time and repeating events from the board, straight into Google Calendar.
- Keeps a grocery list: type to add, tap to remove.
- Gives each person a note that clears at midnight or stays until wiped.
- Shows temperature, rain, humidity, sunset and moonset for your city.
- Shows up to three extra clocks for family who live elsewhere.
- Switches between a day and a night look at sunrise and sunset.

![Famendar by day](docs/day.png)

![One day, with a column for each person](docs/day-view.png)

## What it adds to Google Calendar

Your events stay in Google Calendar, so everyone keeps using the calendar app on their phone.
Famendar puts the rest of the household around them:

| On the fridge | What it's for |
|---|---|
| One board for everyone | Each person's calendar in their own color, with no Google sign-in on the shared screen |
| Groceries | Anyone walking past can add an item, and a tap removes it |
| A note for each person | "Package at the front desk," gone by morning or kept until wiped |
| Weather, sunset and moonset | A look before you leave the house |
| Family clocks | The time where your parents or friends live |
| Day and night looks | Bright by day, dark in the kitchen at night |

Google Calendar still does the jobs it's good at, such as reminders, invitations and search.

## Who it's for

People under one roof who already use Google Calendar and have a spare screen, especially an iPad that's too old for new apps.

If you have a home server and want chores, meal plans and photos, look at [Prism](https://github.com/sandydargoport/prism).

## What it runs on

Famendar is a web page, so there is nothing to install from an app store.

| Device | What you see |
|---|---|
| iPad on its side, iOS 12 or later | The full board, which was designed for this screen |
| iPhone or Android phone | A phone layout with the same calendar, groceries and notes |
| Android tablet | The full board on its side if the browser window is at least 1024 pixels wide, otherwise the phone layout |
| Mac or Windows PC | The full board at iPad size in the middle of the window |

## Set it up

Do parts 1 to 3 on a computer.
Part 3 is the longest, and you can skip it and come back later.

**You need:**

- A free [GitHub](https://github.com/signup) account, which holds your copy of the code.
- A free [Cloudflare](https://dash.cloudflare.com/sign-up) account, which runs your board.
- A personal Google account, if you want your calendars on the board. Work and school accounts often block these steps.

### Part 1: Put your board online

1. Press this button and sign in to Cloudflare.

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/vrnsd18/famendar)

2. Connect your GitHub account when Cloudflare asks.
3. Find **PASSCODE** and replace `change-me` with your own passcode of 8 or more characters. Everyone at home will use it, so write it down.
4. Leave everything else as it is and start the deploy.
5. When it finishes, open your board's address, which ends in `.workers.dev`. Save it, because every device needs it.

**You should see:** a page that says Famendar and asks for your passcode.

### Part 2: Add your household

1. Enter your passcode. The setup page opens.
2. Under **Your household**, type each person's name and pick a color.
3. Under **Your city**, type your city, press **Search** and pick it from the list.
4. Choose °F or °C and how the clock looks. Add extra clocks if you want them.
5. Press **Save household**.

**You should see:** "Saved" in green. The board now works, with groceries, notes, weather and clocks.

### Part 3: Connect Google Calendar

Your board needs its own Google identity, called a service account.
Think of it as a helper with its own email address: it sees only the calendars you share with it.

**Create the helper**

1. Open [Google Cloud](https://console.cloud.google.com/projectcreate), name the project `Famendar` and press **Create**.
2. Open the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) page, check that Famendar is the project at the top, and press **Enable**.
3. Open [Service accounts](https://console.cloud.google.com/iam-admin/serviceaccounts) and press **Create service account**. Name it `famendar`, press **Create and continue**, skip the optional steps and press **Done**.
4. Click the new account's email address, then **Keys**, **Add key**, **Create new key**, **JSON** and **Create**. A file downloads. It works like a password, so don't send it to anyone.
5. Back on your board's setup page, press **Choose the key file** and pick that file.

**You should see:** "Connected" and the helper's email address, with a **Copy** button.

**Share your calendars with it**

Each person does this for their own calendar, signed in to their own Google account.

1. Open [Google Calendar](https://calendar.google.com/) on a computer.
2. On the left, point at the calendar, press its three dots and choose **Settings and sharing**.
3. Under **Shared with**, press **Add people and groups** and paste the helper's email address.
4. Choose **Make changes and see event details**, then press **Send**.
5. Further down the same page, copy the **Calendar ID**. For your main calendar, it's your Gmail address.
6. On your board's setup page, paste the ID under that person's name.

For **Everyone**, use a calendar you all share.
If you don't have one, press the plus sign next to **Other calendars** in Google Calendar, choose **Create new calendar**, then share it the same way.

When all the IDs are in, press **Save and check calendars**.

**You should see:** "Ready" under each calendar. If not, the message under it tells you what to fix.

Once it works, delete the key file from your Downloads folder. Your board keeps its own copy.

### Part 4: Put it on the fridge

1. On the iPad, open your board's address in Safari and enter your passcode.
2. Tap the Share button, then **Add to Home Screen**.
3. Open Famendar from the new icon, so it fills the screen.
4. In the iPad's Settings, open **Display & Brightness**, then set **Auto-Lock** to **Never**.
5. Keep it plugged in.

**On phones:** do steps 1 and 2. On Android, use Chrome and choose **Add to Home screen** from its menu.

**On a Mac or Windows PC:** open the address in any current browser and bookmark it.

### If something goes wrong

| What you see | What to do |
|---|---|
| "Choose your own passcode in Cloudflare first" or "needs 8 or more characters" | Open your Worker's settings in Cloudflare and change PASSCODE |
| "Can't find it" under a calendar | Check the Calendar ID, and that you shared the calendar with the helper's address |
| "Can see it, but can't add events" | Change the helper's permission to **Make changes and see event details** |
| You want to change names, city or calendars | Tap the gear on the board |

## Update it

The button makes your own copy on GitHub, so updates don't arrive by themselves.
To get the latest version, run this in a clone of your copy:

```bash
git fetch https://github.com/vrnsd18/famendar main
git checkout FETCH_HEAD -- src public migrations scripts test package.json package-lock.json
git commit -m "Update Famendar"
git push
```

Cloudflare then publishes it.
Your settings, notes and groceries live in the database, so they stay.

## Remove it

1. On the setup page, tap Disconnect Google.
2. In Google Cloud, delete the Famendar project, which also deletes its key.
3. In Google Calendar, stop sharing your calendars with the Famendar address.
4. In Cloudflare, delete the famendar Worker and the famendar D1 database.
5. Delete your copy on GitHub and the icon on each device.

## Privacy

The author never receives your data.
[PRIVACY.md](PRIVACY.md) lists what is stored, where, and for how long.

## Good to know

- Everyone shares one passcode, and anyone who has it can change the settings.
- Weeks start on Sunday.
- There are no reminders yet. For now, turn on notifications for the shared calendar in Google Calendar on each phone.

## Work on it

You need Node 22 or newer.

| Command | What it does |
|---|---|
| `npm install` | Installs the one tool Famendar uses, Cloudflare's Wrangler |
| `npm run demo` | Opens the demo at http://localhost:8788 |
| `npm test` | Runs every test against a stand-in for Google |
| `npm run dev` | Runs the full app locally; first copy `.dev.vars.example` to `.dev.vars` and change the passcode |

The pages are plain HTML, CSS and JavaScript with no build step, because iOS 12 can't run most modern frameworks' output.

Famendar was designed by Varun Sood and built with Claude Code.
Weather data comes from [Open-Meteo](https://open-meteo.com/), which is free for non-commercial use.

## License

[MIT](LICENSE)
