# Hosiery factory manager (demo)

Live demo: https://corestacktechnologies9.github.io/Hosiery-Manufacturing/

Or open `index.html` in a browser. There is no build step and no server. All data in the demo is made up.

- `model.js`: business rules (stock, lots, job work, wages, GST, costing) and the sample data. No page code.
- `app.js`: screens and forms. Every change goes through `commit()`, which saves and allows one undo.
- `app.css`: styling, light and dark.
- When a `.css` or `.js` file changes, raise the `?v=` number in `index.html` so browsers fetch the new copy.
- `test/`: rule tests. Run `node --test`.

Data is kept in the browser's localStorage. The full version needs a server, a database and logins.
