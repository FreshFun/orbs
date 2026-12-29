# ORBBOUND
Run: `npm install`, then `npm start`, then open http://localhost:3000 (Node 18+). Phaser loads from a CDN.
To race yourself, use two different browsers or one private window. Ratings are saved in data.json.
Friends on your network can open http://YOUR-IP:3000. Internet play needs the folder hosted on a Node host.

server.js (authoritative physics, matchmaking, ratings, chat), js/net.js (prediction, menu, chat),
js/trials.js (time trials and ghosts), js/watch.js (watching someone's run and the keys they pressed), js/help.js (the ! blocks in Global that explain each move, and the tips for new players), js/tutorial.js (the tutorial, started from Settings; its map is OB.lesson in js/level.js), js/chess.js (the rules of chess, shared), js/table.js (the chess table in Global), js/tag.js (the Tag pad in Global; the rules are in server.js), js/orb.js (movement, shared by client and server), js/config.js (tuning).
style.css (all styling), index.html (page layout).
Add a skin: put a square transparent PNG in img/ and add a line to OB.SKINS in js/config.js, then restart. The same file sets how each skin is unlocked and where each rank starts.
Progress (play time, wins, win and day streaks, hooks, jumps, chat words, the secret spot, rating) is saved in data.json and belongs to the player's browser. Keep data.json when you update the site.
Best time trial times are part of that progress, saved under the map's name. The recorded runs are kept next to it, in ghosts.json or the online database. If you change a race map, give it a new name so the old times don't count for it.
Hosts that wipe files on every update (such as Render's free plan) need an online database: make a free Redis database at https://console.upstash.com, then set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in the host's environment settings. Never put those keys in the code. The server log says where progress is being saved. Without the keys, data.json is used.
Owner role: it belongs to the username FreshFun, and the first browser to pick it keeps it. Optional lock: set the OWNER_KEY environment variable, then type /owner yourpassword in Global chat to get the name.

Co-owner role: it belongs to the username Jacob. Set the JACOB_KEY environment variable to its password; whoever picks that name is then asked for it. Without JACOB_KEY nobody can have the name.

Mod menu: FreshFun and Jacob have it in Global (the Mod menu button, or M). A ban belongs to the player's browser. An orb that a mod takes away stays locked, even if it was earned, until a mod gives it back.
Bots: FreshFun can type /bots in Global chat to call 20 of them, and again to send them away. js/bots.js is how they play.
