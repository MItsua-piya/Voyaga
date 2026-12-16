# Voyago 🌍

A full-stack home rental platform, inspired by Airbnb. Hosts list their homes, and guests book them by date and pay online.

**Live demo:** [voyago-travel-6lqd.onrender.com](https://voyago-travel-6lqd.onrender.com/listings)

> Payments run in Razorpay **Test Mode**, so no real money is charged. To try one, choose **Netbanking**, pick any bank and click **Success**. The first page can take up to a minute to load because the site is on a free plan.

## Highlights

- **No double bookings.** Each night is its own database record with a unique index, so MongoDB refuses the second booking even when two guests click at the same moment.
- **Payments checked on the server.** The price always comes from the database, and every payment signature is verified.
- **Late payments are refunded automatically** if someone else has already taken the dates.
- **A webhook confirms the booking** even if the guest closes the tab right after paying.

## Features

**Guests**

- Browse, search and filter homes, and see them on a map
- Book with a date picker that blocks nights already taken
- Pay by card, UPI, netbanking or wallet
- See trips, cancel, and get refunds
- Leave reviews with star ratings

**Hosts**

- Separate login page and dashboard with homes, bookings and earnings
- Add, edit and delete homes with a photo
- Cancel a booking, which always gives the guest a full refund

**Accounts and emails**

- A guest can become a host with one click
- Forgot password, using a link that works once and expires after 60 minutes
- Emails for bookings, cancellations and refunds

## Tech stack

| Part               | Tools                                          |
| ------------------ | ---------------------------------------------- |
| Server             | Node.js, Express 5                             |
| Pages              | EJS, Bootstrap 5                               |
| Database           | MongoDB Atlas, Mongoose                        |
| Login and sessions | Passport.js, express-session, connect-mongo    |
| Validation         | Joi                                            |
| Photos             | Multer, Cloudinary                             |
| Maps               | Mapbox                                         |
| Payments           | Razorpay                                       |
| Emails             | Brevo                                          |
| DevOps             | Docker, Docker Compose, GitHub Actions, Render |

## Architecture

One Express app that follows MVC. Booking, payment and email rules live in `services/`.

```mermaid
flowchart LR
  Browser --> Routes[Routes and guards]
  Routes --> Controllers
  Controllers --> Views[EJS views]
  Views --> Browser
  Controllers --> Services
  Controllers --> Models
  Services --> Models
  Models --> MongoDB[(MongoDB Atlas)]
  Services --> Razorpay
  Services --> Brevo
  Controllers --> Mapbox
  Routes --> Cloudinary
  Razorpay -- webhook --> Controllers
```

### How a booking works

1. The guest picks dates, and the server checks them and works out the price.
2. The nights are held for 15 minutes while the guest pays.
3. Razorpay takes the payment. The server checks the signature, order and amount.
4. The booking is confirmed, and the guest and host get an email.
5. If the guest doesn't pay in time, the nights open up again.

### Cancellation rules

| Who cancels                           | Refund                     |
| ------------------------------------- | -------------------------- |
| Guest, 2 or more days before check-in | Full amount, including GST |
| Guest, later than that                | None                       |
| Host, any time before check-in day    | Full amount, including GST |

## Project structure

```
Wanderlust/
├── app.js              # starts the app: database, sessions, login, routes
├── middleware.js       # guards: logged in, host, owner, valid input
├── schema.js           # Joi rules for forms
├── cloudConfig.js      # Cloudinary setup
├── controllers/        # what happens for each request
├── models/             # User, Listing, Review, Booking, BookedNight
├── routes/             # web addresses
├── services/           # booking, payment, refund and email rules
├── utils/              # dates, pricing, Razorpay, map lookup
├── views/              # EJS pages and emails
├── public/             # CSS and browser scripts
├── init/               # sample data and a host payout script
├── Dockerfile
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## Run it locally

You need Node.js 24 and free accounts on MongoDB Atlas, Cloudinary and Mapbox. Payments also need a Razorpay account.

```bash
git clone https://github.com/MItsua-piya/Wanderlust.git
cd Wanderlust
npm install
cp .env.example .env
npm run dev
```

Fill in `.env` before the last command, then open `http://localhost:8080/listings`.

### Environment variables

| Variable                                          | What it is for                                                 | Needed       |
| ------------------------------------------------- | -------------------------------------------------------------- | ------------ |
| `ATLASDB_URL`                                     | MongoDB connection                                             | Always       |
| `SECRET`                                          | Signs the login cookie. Use a long random string               | Always       |
| `CLOUD_NAME`, `CLOUD_API_KEY`, `CLOUD_API_SECRET` | Photo uploads                                                  | Always       |
| `MAP_TOKEN`                                       | Mapbox                                                         | Always       |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`          | Payments. Use the `rzp_test_` keys                             | For payments |
| `RAZORPAY_WEBHOOK_SECRET`                         | Checks webhook calls                                           | Live site    |
| `BREVO_API_KEY`, `MAIL_FROM`                      | Emails. On localhost they print in the terminal if left empty  | Live site    |
| `SUPPORT_EMAIL`                                   | Contact address on the Privacy and Terms pages                 | Optional     |
| `SITE_URL`                                        | Site address used in emails. Not needed on Render or localhost | Other hosts  |

Never commit `.env`. It is already in `.gitignore`.

### With Docker

```bash
docker compose up
```

This starts the app and a local MongoDB. To use that database, set `ATLASDB_URL=mongodb://mongo:27017/wanderlust` in `.env`.

## Deployment

- **GitHub Actions** installs the packages and builds the Docker image on every push and pull request to `main`.
- **Render** builds and runs the site from this repo. Add the variables above under **Environment**.

### Razorpay webhook

In the Razorpay dashboard, go to **Account & Settings → Webhooks** and add:

- **URL:** `https://your-site/payments/webhook`
- **Secret:** the same value as `RAZORPAY_WEBHOOK_SECRET`
- **Events:** `payment.authorized`, `payment.captured`, `refund.processed`, `refund.failed`

### Paying hosts

By default the platform receives the whole payment and pays the host itself. With Razorpay Route enabled, a host's share can go straight to their linked account:

```bash
node init/setPayout.js <host username> <acc_...>
```

## Main routes

| Method      | Route                             | Purpose                             |
| ----------- | --------------------------------- | ----------------------------------- |
| GET         | `/listings`                       | All homes. Filter with `?category=` |
| GET         | `/listings/search?q=`             | Search                              |
| GET         | `/listings/:id`                   | One home                            |
| POST        | `/listings`                       | Add a home (hosts)                  |
| PUT, DELETE | `/listings/:id`                   | Edit or delete a home (owner)       |
| POST        | `/listings/:id/reviews`           | Add a review                        |
| DELETE      | `/listings/:id/reviews/:reviewId` | Delete a review (author)            |
| GET, POST   | `/signup`, `/login`               | Guest signup and login              |
| GET, POST   | `/host/signup`, `/host/login`     | Host signup and login               |
| GET, POST   | `/host/become`                    | Turn a guest account into a host    |
| GET         | `/host/dashboard`                 | Homes, bookings and earnings        |
| GET, POST   | `/forgot`, `/reset/:token`        | Password reset                      |
| POST        | `/listings/:id/bookings`          | Hold dates                          |
| GET         | `/bookings`, `/bookings/:id`      | Trips, and one booking              |
| POST        | `/bookings/:id/order`             | Start a payment                     |
| POST        | `/bookings/:id/verify`            | Verify a payment                    |
| POST        | `/bookings/:id/cancel`            | Cancel                              |
| POST        | `/bookings/:id/refund`            | Retry a failed refund               |
| POST        | `/payments/webhook`               | Razorpay webhook                    |

## Security

- Passwords are stored as salted PBKDF2 hashes
- Login cookies are `httpOnly` and `SameSite=Lax`, and HTTPS-only on the live site
- Payment and webhook signatures are checked with HMAC-SHA256
- Only the guest and host can open a booking, and only the owner can change a home
- Card and UPI details go straight to Razorpay and never reach this server
- Password reset links are stored only as hashes

## What's next

- [ ] Automated tests in GitHub Actions
- [ ] Reviews only from guests who stayed
- [ ] Search by dates and number of guests
- [ ] Several photos per home
- [ ] Limit on wrong password attempts
- [ ] Admin panel

## Author

**Priya Wankhade**
[GitHub](https://github.com/MItsua-piya) · [LinkedIn](https://linkedin.com/in/priya-wankhade-338a67331) · [priyawankhade0314@gmail.com](mailto:priyawankhade0314@gmail.com)

This is a learning project. You're welcome to fork it and change it.
