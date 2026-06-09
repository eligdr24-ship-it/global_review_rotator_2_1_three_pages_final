# Global Review Rotator 2.1 — Three Page Final

Pages:

- `/` — Simple user page with only the current text suggestion card
- `/premium` — Premium user page with statistics, activity, and history
- `/admin` — Admin dashboard with Excel upload, reset tools, search, and Excel report download

Updates included:

- Standard user page has no menus, no statistics, and no extra options
- Premium user page keeps the statistics dashboard
- Admin page remains full control panel
- Links are selected randomly from remaining links, not by list order
- Items are removed only after `Mark Done + Load Next`

Deploy on Render:

Build Command:
```bash
npm install
```

Start Command:
```bash
npm start
```

Environment variable:
```bash
ADMIN_PASSWORD=your-secret-password
```
