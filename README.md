# rodent-link

One login for `/chat`, `/music`, `/pictures` and `/space` on port 2030.

## Run

1. `npm install`
2. Create `.env` with `INITIAL_PASSWORD=<first password>` (needed only on first run; never commit it).
3. `npm start`, then open http://localhost:2030

Users: `marmot`, `chinchila`. The first login asks you to set your own password (8+ characters).

By default only this machine can connect. Set `HOST=0.0.0.0` in `.env` to allow others,
and do that only after both users have changed their passwords: until then anyone who
knows the first password can take an account.

Password hashes are kept in `data/users.json`. Each machine has its own copy.
The server speaks plain HTTP, so put HTTPS in front of it before using it over the internet.

## Services

`/` is Rodent Link, which opens the five apps. Each has a back button to it and its own tabs.

- `/chat` (Rodent Chat): live chat over WebSocket between the two users. History is kept in `data/chat.jsonl`.
- `/music` (Rodent Music): tabs for all music, albums, upload and new album. Both users upload MP3, FLAC, MP4
  or M4A (500 MB each at most) into one shared pool. Title, artist, album and cover are read from the file's
  tags; the `⋯` button on a song edits them or adds it to an album. There is no delete yet.
  Files with several ID3 tags in a row are kept, but their tags are not read (they can exhaust memory).
- `/pictures` (Rodent Pictures): add JPEG, PNG or WebP pictures (25 MB each at most) to a day, with a description.
  Both users see them grouped by day, newest first, and can edit any day or description. There is no delete yet.
  Kept in `data/pictures/` and `data/pictures.json`.
- `/account` (Rodent Account): profile, password change, and signing out of every device.
- `/space` (Rodent Space): a pastel island you both explore at once. Seven biomes, ponds, beach and sea,
  eleven kinds of animals to meet, pet and feed, food to pick and fish, campfires, emotes and gifts, a map
  and a journal. Keep health, food and water up; fainting only sends you back to camp. Stand beside a wish
  stone together to light it. Computer: WASD or arrows, Shift to run, drag to look, wheel to zoom, E/F to act.
  Phone: thumb stick, on-screen buttons, pinch to zoom. Progress is saved in `data/space.json`.

## Cloudflare Tunnel

Point the tunnel's public hostname at `http://localhost:2030` and add to `.env`:

    ALLOWED_HOSTS=your.domain
    TRUST_CLOUDFLARE=1

Change both first passwords before the tunnel can reach the app. Cloudflare limits upload size
(100 MB on the free plan), below the app's own 500 MB.

## Security

- Only `localhost` and IP addresses are accepted as host names (blocks DNS rebinding). To use a
  domain name, set `ALLOWED_HOSTS=name1,name2` in `.env`.
- Salted scrypt password hashes; random session ids in `HttpOnly`, `SameSite=Lax` cookies.
- Brute force: 5 wrong tries per IP and username, 20 per IP overall, then a 15 minute lock.
  IPv6 is counted per /64. Counts and sessions reset when the server restarts.
- Behind a reverse proxy every client shares the proxy's IP, so the limits would need changing.
- Guessing spread over many IPs is not stopped by these limits; strong passwords are the defence.

## Test

`npm test`
