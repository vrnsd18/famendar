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
- Adds one-time and repeating events from the board, straight into Google Calendar.
- Keeps a grocery list: type to add, tap to remove.
- Gives each person a note that clears at midnight or stays until wiped.
- Shows temperature, rain, humidity, sunset and moonset for your city.
- Shows up to three extra clocks for family who live elsewhere.
- Switches between a day and a night look at sunrise and sunset.

![Famendar by day](docs/day.png)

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

## What it runs on

Famendar is a web page, so there is nothing to install from an app store.

| Device | What you see |
|---|---|
| iPad on its side, iOS 12 or later | The full board, which was designed for this screen |
| iPhone or Android phone | A phone layout with the same calendar, groceries and notes |
| Android tablet | The full board on its side if the browser window is at least 1024 pixels wide, otherwise the phone layout |
| Mac or Windows PC | The full board at iPad size in the middle of the window |

If you have a home server and want chores, meal plans and photos, look at [Prism](https://github.com/sandydargoport/prism).

## Set it up

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account and a free GitHub account.
Use a computer for this part.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/vrnsd18/famendar)

1. Press the button and make up a passcode of 8 or more characters.
2. Open the address Cloudflare gives you and enter the passcode.
3. Follow the setup page: names, city, then Google Calendar.
4. On the iPad or an iPhone, open the same address in Safari, then tap Share and Add to Home Screen. On Android, open it in Chrome and choose Add to Home screen from the menu.
5. On the fridge device, set the screen to stay on (Auto-Lock to Never on an iPad), and keep it plugged in.

Google Calendar is the longest step because Google makes you create a key.
The setup page walks you through it and checks each calendar for you.
You can skip it and add it later.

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
