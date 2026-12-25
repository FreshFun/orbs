# ORBBOUND
Run: `npm install`, then `npm start`, then open http://localhost:3000 (Node 18+). Phaser loads from a CDN.
To race yourself, use two different browsers or one private window. Ratings are saved in data.json.
Friends on your network can open http://YOUR-IP:3000. Internet play needs the folder hosted on a Node host.

server.js (authoritative physics, matchmaking, ratings, chat), js/net.js (prediction, menu, chat),
js/orb.js (movement, shared by client and server), js/config.js (tuning).
style.css (all styling), index.html (page layout).
Add a skin: put a square transparent PNG in img/ and add a line to OB.SKINS in js/config.js, then restart. The same file sets how each skin is unlocked and where each rank starts.
Progress (play time, wins, hooks, chat words, rating) is saved in data.json and belongs to the player's browser. Keep data.json when you update the site.
Owner role: it belongs to the username FreshFun, and the first browser to pick it keeps it. Optional lock: set the OWNER_KEY environment variable, then type /owner yourpassword in Global chat to get the name.
