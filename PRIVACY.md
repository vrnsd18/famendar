# Privacy

Famendar has no central server.
Each household runs its own copy in its own Cloudflare account, and the author of Famendar never receives anyone's data.

## What your copy stores in your Cloudflare account

| What | How long |
|---|---|
| Names, colors, city, clocks and calendar IDs | Until you change them |
| Notes | "Clears tonight" notes are erased just after midnight; the rest stay until wiped |
| Groceries | Removed items are erased within the hour |
| Google key | Until you tap Disconnect Google |
| Passcode | Until you change it in Cloudflare |
| Internet address of a device that enters a wrong passcode | Erased by the next hourly cleanup after 15 minutes |

Cloudflare also keeps short-lived visit and error logs, and automatic database backups that can hold erased items for several days.

## What only passes through

Calendar events stay in Google Calendar.
Famendar asks Google for titles, times, the repeat link and whether the calendar's owner declined.
It never asks for descriptions, locations, video links or guest names.

## Who else sees anything

- **Google** sees calendar requests from your copy.
- **Open-Meteo** gets your city's location for the weather and the city names you search for, straight from your device.

There are no ads, analytics or trackers.

## Who can open your board

Anyone with your address and passcode can see and change everything on the board, including the settings.
The Google key itself is never shown again after you add it.
Don't put passwords, door codes or medical details in notes.
