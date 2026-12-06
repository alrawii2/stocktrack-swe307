# Tests

| Test cases | How to run | Needs |
|---|---|---|
| **TC01–TC14**: stock rules, sales, orders, purchase orders, sign-in, password storage | Open `run-tests.html` in a browser (double-click is enough) | nothing |
| **TC16**: no sideways scrolling at 375 px width, storefront and admin panel | `npm install`, then `node responsive-check.mjs` (add the live addresses to check the deployed sites) | Node 18+, Google Chrome |
| **TC15**: store ↔ admin sync on the live sites | manual, two browser tabs (steps below) | the deployed sites |

`run-tests.html` loads the real `public/assets/data.js` with `window.STOCKTRACK_TEST = true`. In that mode the data module uses its own
storage key (`stocktrack-test`) and switches the cloud sync off, so a test run can never change the shop data.

## TC15: store ↔ admin sync (live sites)

1. Open the storefront (`https://anasravioglu.pages.dev`), sign in as the demo customer, add one item to the bag and place the order.
2. Open the admin panel (`https://admin.anasravioglu.pages.dev`) in another tab and sign in as the demo admin.
3. Within about five seconds the admin overview shows the lower unit count and the Orders page lists the new Pending order.
4. Settings → Reset demo data restores the baseline for the next run.
