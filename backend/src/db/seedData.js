// Demo content for the seed script. Kept separate so seed.js stays readable.

export const DEMO_USERS = [
  { key: 'admin', name: 'Aarav Mehta', email: 'admin@testledger.dev', password: 'Admin@123', role: 'admin' },
  { key: 'lead', name: 'Neha Kapoor', email: 'lead@testledger.dev', password: 'Lead@1234', role: 'test-lead' },
  { key: 'tester', name: 'Rohan Verma', email: 'tester@testledger.dev', password: 'Tester@123', role: 'tester' },
  { key: 'viewer', name: 'Ananya Iyer', email: 'viewer@testledger.dev', password: 'Viewer@123', role: 'read-only' },
  { key: 'priya', name: 'Priya Sharma', email: 'priya@testledger.dev', password: 'Tester@123', role: 'tester' },
  { key: 'karan', name: 'Karan Singh', email: 'karan@testledger.dev', password: 'Tester@123', role: 'tester' },
  { key: 'vikram', name: 'Vikram Rao', email: 'vikram@testledger.dev', password: 'Lead@1234', role: 'test-lead' },
];

// [title, priority, type, tags, preconditions, steps[[action, expected]], description]
export const SHOP_CASES = [
  // --- Authentication
  ['Login with valid email and password', 'critical', 'smoke', ['auth', 'login'], 'A registered, active user exists', [
    ['Open the login page', 'Login form with email and password fields is shown'],
    ['Enter a valid email and password', 'Fields accept input, password is masked'],
    ['Click "Sign in"', 'User is redirected to the home page and sees their name in the header'],
  ], 'Happy-path login for a registered customer.'],
  ['Login fails with wrong password', 'high', 'functional', ['auth', 'login', 'negative'], 'A registered user exists', [
    ['Enter a valid email and an incorrect password', 'Input is accepted'],
    ['Click "Sign in"', 'Error "Invalid email or password" is shown, user stays on login page'],
  ], 'Error message must not reveal whether the email exists.'],
  ['Account locks after 5 failed login attempts', 'high', 'functional', ['auth', 'security'], 'A registered user exists', [
    ['Attempt login with a wrong password 5 times', 'Each attempt shows the generic error'],
    ['Attempt a 6th login with the correct password', 'User is told to try again later'],
  ], null],
  ['Password reset email is delivered', 'medium', 'integration', ['auth', 'email'], 'User has access to their mailbox', [
    ['Click "Forgot password" and submit a registered email', 'Confirmation message is displayed'],
    ['Open the reset email', 'Email arrives within 2 minutes with a single-use link'],
    ['Follow the link and set a new password', 'Password updated, user can log in with the new password'],
  ], null],
  ['Session expires after inactivity', 'medium', 'functional', ['auth', 'session'], 'User is logged in', [
    ['Leave the app idle for 30 minutes', 'No requests are made'],
    ['Click any link that needs auth', 'User is redirected to login with a "session expired" notice'],
  ], null],
  ['Social login with Google', 'low', 'integration', ['auth', 'oauth'], 'Google test account available', [
    ['Click "Continue with Google"', 'Google consent screen opens'],
    ['Approve access', 'User returns logged in; account created on first login'],
  ], null],

  // --- Search & catalog
  ['Search returns relevant products', 'high', 'functional', ['search'], 'Catalog has indexed products', [
    ['Type "running shoes" in the search bar', 'Suggestions appear after 2 characters'],
    ['Press Enter', 'Results page lists running shoes first, with result count'],
  ], null],
  ['Search with no results shows suggestions', 'low', 'ui', ['search', 'empty-state'], null, [
    ['Search for "zzqxv"', 'Empty state with "Did you mean" and popular categories is displayed'],
  ], null],
  ['Filter products by price range', 'medium', 'functional', ['search', 'filters'], null, [
    ['Open the Shoes category', 'Products and filter panel are shown'],
    ['Set price filter to 1000 - 3000', 'Only products within range are listed, count updates'],
    ['Clear the filter', 'Full list returns'],
  ], null],
  ['Product detail page shows stock status', 'medium', 'ui', ['catalog'], 'Product with limited stock exists', [
    ['Open a product with stock below 5', '"Only N left" badge is visible'],
    ['Open an out-of-stock product', '"Add to cart" is disabled and "Notify me" is offered'],
  ], null],
  ['Product images load in gallery', 'low', 'ui', ['catalog', 'images'], null, [
    ['Open any product page', 'Main image loads in under 2 seconds'],
    ['Click thumbnail 3', 'Main image switches without page reload'],
  ], null],
  ['Sort products by price low to high', 'low', 'functional', ['search', 'sorting'], null, [
    ['Choose "Price: Low to High" from sort menu', 'Products are ordered ascending by final price'],
  ], null],

  // --- Cart
  ['Add product to cart', 'critical', 'smoke', ['cart'], 'User is on a product page', [
    ['Select size and click "Add to cart"', 'Cart badge increments, toast confirms the item'],
    ['Open the cart', 'Item shows with correct size, quantity 1 and price'],
  ], null],
  ['Update item quantity in cart', 'high', 'functional', ['cart'], 'Cart contains one item', [
    ['Increase quantity to 3', 'Line total and order subtotal update immediately'],
    ['Decrease to 0', 'Item is removed and empty-cart state is shown'],
  ], null],
  ['Cart persists across sessions', 'medium', 'regression', ['cart', 'session'], 'Logged-in user with items in cart', [
    ['Log out and log back in', 'Cart still contains the same items'],
  ], null],
  ['Apply valid coupon code', 'high', 'functional', ['cart', 'promotions'], 'Coupon SAVE10 is active', [
    ['Enter SAVE10 and click Apply', 'Discount line shows -10% and total updates'],
  ], null],
  ['Expired coupon is rejected', 'medium', 'functional', ['cart', 'promotions', 'negative'], 'Coupon OLD50 is expired', [
    ['Enter OLD50 and click Apply', 'Error "This coupon has expired" is shown, total unchanged'],
  ], null],

  // --- Checkout & payments
  ['Guest checkout end to end', 'critical', 'regression', ['checkout'], 'Cart has at least one in-stock item', [
    ['Proceed to checkout as guest', 'Address form is shown'],
    ['Fill shipping address and continue', 'Delivery options with dates are listed'],
    ['Pay with test card 4111 1111 1111 1111', 'Order confirmation page with order number is shown'],
  ], null],
  ['Checkout with saved address', 'high', 'functional', ['checkout', 'address'], 'Logged-in user with a saved address', [
    ['Proceed to checkout', 'Saved address is pre-selected'],
    ['Continue to payment', 'Address summary matches saved address'],
  ], null],
  ['Payment declined shows clear error', 'critical', 'functional', ['payments', 'negative'], 'Use decline test card 4000 0000 0000 0002', [
    ['Submit payment with the decline card', 'Message "Your card was declined" is shown'],
    ['Check orders list', 'No order was created'],
  ], null],
  ['UPI payment flow', 'high', 'integration', ['payments', 'upi'], 'Sandbox UPI handle available', [
    ['Choose UPI and enter success@upi', 'Collect request is sent'],
    ['Approve on the mock app', 'Order is confirmed within 30 seconds'],
  ], null],
  ['Cash on delivery limit enforced', 'medium', 'functional', ['payments', 'cod'], 'Cart total above 50,000', [
    ['Open payment options', 'COD is disabled with tooltip explaining the limit'],
  ], null],
  ['Order total includes GST correctly', 'critical', 'regression', ['checkout', 'tax'], 'Cart with taxable items', [
    ['Go to order summary', 'GST is listed per item category'],
    ['Compare with invoice', 'Invoice totals match the summary to the paisa'],
  ], null],
  ['3-D Secure challenge completes', 'high', 'integration', ['payments', '3ds'], 'Use 3DS test card', [
    ['Pay with the 3DS card', 'Bank challenge page opens in a modal'],
    ['Enter OTP 123456', 'Payment succeeds and order is placed'],
  ], null],

  // --- Orders & account
  ['Order history lists past orders', 'medium', 'functional', ['orders', 'account'], 'User has 3+ orders', [
    ['Open My Orders', 'Orders listed newest first with status chips'],
    ['Open one order', 'Items, address, payment and tracking are shown'],
  ], null],
  ['Cancel order before shipment', 'high', 'functional', ['orders'], 'Order in "Placed" state', [
    ['Click "Cancel order" and choose a reason', 'Confirmation modal appears'],
    ['Confirm', 'Status becomes Cancelled, refund initiated email sent'],
  ], null],
  ['Download invoice PDF', 'low', 'functional', ['orders', 'invoice'], 'Delivered order exists', [
    ['Click "Download invoice"', 'PDF downloads and opens with correct GSTIN and totals'],
  ], null],
  ['Update profile phone number with OTP', 'medium', 'functional', ['account', 'otp'], 'Logged-in user', [
    ['Edit phone number and request OTP', 'OTP sent to the new number'],
    ['Enter the OTP', 'Phone number saved and verified badge shown'],
  ], null],
  ['Wishlist add and remove', 'low', 'ui', ['account', 'wishlist'], 'Logged-in user', [
    ['Click heart icon on a product', 'Icon fills and item appears in Wishlist'],
    ['Click it again', 'Item removed from Wishlist'],
  ], null],

  // --- API
  ['GET /products returns paginated list', 'high', 'api', ['api', 'catalog'], 'API base URL configured', [
    ['Call GET /products?page=1&limit=20', '200 OK, 20 items, pagination metadata present'],
    ['Call with page beyond last page', '200 OK with empty items array'],
  ], null],
  ['POST /cart validates payload', 'high', 'api', ['api', 'cart', 'negative'], 'Valid auth token', [
    ['POST /cart with quantity = -1', '400 with validation error on quantity'],
    ['POST /cart with unknown productId', '404 product not found'],
  ], null],
  ['Auth token required for /orders', 'critical', 'api', ['api', 'security'], null, [
    ['Call GET /orders without Authorization header', '401 Unauthorized'],
    ['Call with an expired token', '401 with "token expired" message'],
  ], null],
  ['Rate limiting on /login', 'medium', 'api', ['api', 'security'], null, [
    ['Send 6 failed POST /login requests in a minute', '6th request returns 429 with Retry-After header'],
  ], null],
  ['Webhook from payment gateway updates order', 'critical', 'integration', ['api', 'payments', 'webhook'], 'Signed test webhook payload', [
    ['POST payment.succeeded webhook with valid signature', '200 OK, order moves to Paid'],
    ['Replay the same webhook', 'Handled idempotently, no duplicate state change'],
    ['Send with invalid signature', '400 and event is logged'],
  ], null],

  // --- UI / cross-browser
  ['Header renders correctly on mobile', 'medium', 'ui', ['ui', 'responsive'], 'Viewport 375x812', [
    ['Open home page', 'Hamburger menu shown, logo centred, cart icon visible'],
    ['Open the menu', 'Drawer slides in with categories'],
  ], null],
  ['Dark mode respects system preference', 'low', 'ui', ['ui', 'theme'], 'OS set to dark mode', [
    ['Open the site', 'Dark theme is applied without flash of light theme'],
  ], null],
  ['Checkout works on Safari 17', 'high', 'regression', ['ui', 'cross-browser', 'checkout'], 'Safari 17 on macOS', [
    ['Complete a guest checkout', 'No layout breaks, order placed successfully'],
  ], null],
  ['Keyboard navigation through checkout', 'medium', 'ui', ['ui', 'accessibility'], null, [
    ['Navigate checkout using Tab/Shift+Tab only', 'Focus order is logical and visible on every control'],
    ['Submit the form with Enter', 'Form submits, errors are announced to screen readers'],
  ], null],

  // --- Smoke / regression basics
  ['Home page loads under 3 seconds', 'high', 'smoke', ['performance', 'home'], 'Throttled 4G profile', [
    ['Load home page with cache cleared', 'Largest Contentful Paint < 3s'],
  ], null],
  ['All main navigation links work', 'medium', 'smoke', ['navigation'], null, [
    ['Click each top-level nav link', 'Every link loads a page with HTTP 200, no console errors'],
  ], null],
  ['Newsletter signup', 'low', 'functional', ['marketing'], null, [
    ['Enter email in footer signup and submit', 'Success message shown, duplicate signup handled gracefully'],
  ], null],
  ['Price shown in INR with correct formatting', 'medium', 'regression', ['catalog', 'i18n'], null, [
    ['Open a product priced at 125000', 'Price shown as ₹1,25,000'],
  ], null],
  ['Recently viewed products carousel', 'low', 'ui', ['catalog'], 'User has viewed 3 products', [
    ['Return to home page', 'Recently viewed carousel lists those 3 products in order'],
  ], null],
  ['Return request for delivered order', 'medium', 'functional', ['orders', 'returns'], 'Order delivered within 7 days', [
    ['Click "Return item" and pick a reason', 'Pickup slots are offered'],
    ['Confirm a slot', 'Return created, status shows Return requested'],
  ], null],
];

export const SHOP_SUITES = [
  { name: 'Smoke Suite', description: 'Fast sanity checks run on every deployment.', match: (tc) => tc.type === 'smoke' || tc.priority === 'critical' },
  { name: 'Checkout & Payments Regression', description: 'Everything between cart and order confirmation.', match: (tc) => tc.tags.some((t) => ['checkout', 'payments', 'cart'].includes(t)) },
  { name: 'Authentication', description: 'Login, session and account security.', match: (tc) => tc.tags.includes('auth') },
  { name: 'API Contract Tests', description: 'REST API behaviour and error handling.', match: (tc) => tc.type === 'api' },
  { name: 'UI & Accessibility', description: 'Responsive layout, theming and a11y checks.', match: (tc) => tc.type === 'ui' },
];

export const BANK_CASES = [
  ['Create beneficiary with valid IFSC', 'high', 'api', ['beneficiary'], [['POST /beneficiaries with valid IFSC', '201 Created']]],
  ['Reject beneficiary with invalid IFSC', 'medium', 'api', ['beneficiary', 'negative'], [['POST /beneficiaries with IFSC "ABCD"', '400 with field error']]],
  ['IMPS transfer under daily limit', 'critical', 'integration', ['transfer', 'imps'], [['Transfer 5,000 via IMPS', 'Transfer succeeds, balance updated']]],
  ['Transfer above daily limit blocked', 'critical', 'functional', ['transfer', 'limits'], [['Transfer 2,00,001', '422 limit exceeded']]],
  ['Account statement for date range', 'medium', 'api', ['statement'], [['GET /statement?from&to', 'Transactions within range only']]],
  ['MPIN change requires old MPIN', 'high', 'functional', ['security'], [['Change MPIN with wrong old MPIN', 'Rejected with error']]],
  ['Biometric login on supported device', 'medium', 'ui', ['auth', 'biometric'], [['Enable biometrics and relaunch', 'Fingerprint prompt shown']]],
  ['Session timeout after 5 minutes', 'high', 'functional', ['auth', 'session'], [['Stay idle for 5 minutes', 'Logged out automatically']]],
  ['Duplicate transaction idempotency', 'critical', 'api', ['transfer', 'idempotency'], [['Replay the same Idempotency-Key', 'Second request returns original result']]],
  ['Balance enquiry smoke', 'critical', 'smoke', ['balance'], [['Open dashboard', 'Balance visible within 2s']]],
  ['Mini statement shows last 10 transactions', 'low', 'ui', ['statement'], [['Open mini statement', '10 most recent transactions listed']]],
  ['Push notification on debit', 'medium', 'integration', ['notifications'], [['Make a debit transaction', 'Push notification within 10s']]],
];

const MODULES = ['Login', 'Search', 'Cart', 'Checkout', 'Profile', 'Orders', 'Reports', 'Settings', 'Notifications', 'Admin'];
const VERBS = ['Validate', 'Verify', 'Check', 'Ensure', 'Confirm'];
const THINGS = ['field validation', 'error message', 'empty state', 'pagination', 'sorting', 'permissions', 'audit entry', 'API response', 'loading state', 'boundary values'];

/** Generated cases for the "Performance Sandbox" project (virtual scrolling demo). */
export function generateSandboxCases(count, rng) {
  const priorities = ['low', 'medium', 'medium', 'high', 'critical'];
  const types = ['functional', 'integration', 'regression', 'smoke', 'ui', 'api'];
  const cases = [];
  for (let i = 1; i <= count; i += 1) {
    const mod = MODULES[i % MODULES.length];
    cases.push({
      title: `${VERBS[i % VERBS.length]} ${mod.toLowerCase()} ${THINGS[Math.floor(rng() * THINGS.length)]} #${i}`,
      priority: priorities[Math.floor(rng() * priorities.length)],
      type: types[Math.floor(rng() * types.length)],
      tags: [mod.toLowerCase(), 'generated'],
      description: `Auto-generated case ${i} for the ${mod} module.`,
    });
  }
  return cases;
}
