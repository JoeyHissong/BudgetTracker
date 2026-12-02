# BudgetTrail

A simple, local-only app for tracking recurring monthly bills. No sign-up, no cloud, no ads — just your bills.

Built with [React Native](https://reactnative.dev) and TypeScript.

## Features

- **Recurring bills** — Add a bill once with a due day and category, and it rolls forward every month automatically.
- **Mark as paid** — Tap a bill to mark it paid for the month and watch your remaining balance update instantly.
- **Monthly summary** — See total due, total paid, and what's left at a glance, broken down by month.
- **Pay schedule tracking** — Track upcoming paydays alongside your bills to see how income lines up with what's due.
- **Bill due reminders** — Turn on local notifications in Settings to get alerted the day each bill is due, with a configurable reminder time. Entirely on-device — no push service involved.
- **Multi-currency** — Choose the currency that matches your budget from the settings panel.
- **Export & import your data** — Download everything as a JSON file from Settings, and restore it later (new device, reinstall, etc.) by importing that same file.
- **Private by design** — Everything is stored locally on-device with AsyncStorage. No account, no server, no tracking.
- **iOS** — A native iOS app built with React Native.

## Project structure

```
App.tsx                   App entry point
src/
  components/             Reusable UI (bill list items, modals, summary card, etc.)
  constants/              Static data (currency list, etc.)
  contexts/                React context providers (currency, theme, reminders)
  hooks/                   Data/state hooks (bills, pay schedule, timeline, bill reminder scheduling)
  notifications/           Local notification scheduling for bill due reminders (via Notifee)
  screens/                 Top-level screens (Home, Settings)
  storage/                 AsyncStorage-backed persistence (bills, pay schedule, settings, backup export/import)
  utils/                   Pure helpers (date math, currency formatting)
  types.ts                 Shared TypeScript types
docs/                      Marketing/landing page, deployed via GitHub Pages
```

# Getting Started

> **Note**: Make sure you have completed the [Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment) guide before proceeding.

## Step 1: Install dependencies

```sh
npm install
```

## Step 2: Start Metro

First, you will need to run **Metro**, the JavaScript build tool for React Native.

To start the Metro dev server, run the following command from the root of the project:

```sh
npm start
```

## Step 3: Build and run the app

With Metro running, open a new terminal window/pane from the root of the project, and use one of the following commands to build and run the app:

### iOS

For iOS, remember to install CocoaPods dependencies (this only needs to be run on first clone or after updating native deps).

If CocoaPods is installed through the Ruby bundler, run this the first time you set up the project:

```sh
bundle install
```

Then, and every time you update native dependencies, run:

```sh
bundle exec pod install
```

If CocoaPods is installed directly (for example `brew install cocoapods`), use `pod install` instead.

For more information, see the [CocoaPods Getting Started guide](https://guides.cocoapods.org/using/getting-started.html).

```sh
npm run ios
```

If everything is set up correctly, you should see the app running in the iOS Simulator or on your connected device. You can also build it directly from Xcode.

## Testing and linting

```sh
npm test     # run the Jest test suite
npm run lint # run ESLint
```

## Releasing to TestFlight

Bump `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` in `ios/BudgetTrail.xcodeproj/project.pbxproj` (and `version` in `package.json`), then run:

```sh
./scripts/release-ios.sh
```

This archives the Release build, strips the embedded React dSYM that App Store validation rejects, and uploads to App Store Connect. Processing in TestFlight usually takes 5-15 minutes.

## Backing up your data

Since everything is stored locally with no account or cloud sync, Settings → Data lets you export a JSON snapshot of all your bills, pay schedule, and preferences, and import it back later (e.g. after reinstalling or switching devices). Importing fully replaces the data currently in the app. This feature uses [`@react-native-documents/picker`](https://react-native-documents.github.io/) for the native save/open dialogs and [`@dr.pogodin/react-native-fs`](https://github.com/birdofpreyru/react-native-fs) for reading/writing the file — both are native modules, so after pulling changes that touch them you'll need to reinstall CocoaPods (`pod install`, or `bundle exec pod install` with bundler) and rebuild the app.

## Bill due reminders

Settings → Reminders has a toggle for "Bill due today" notifications, plus a preset to pick what hour they fire (default 9 AM). Reminders are scheduled on-device for every bill a few months ahead using [`@notifee/react-native`](https://notifee.app) — there's no push service or backend involved. They're also refreshed whenever the app comes back to the foreground, so the schedule doesn't run dry if you don't open the app for a while. Like the backup feature above, Notifee is a native module, so a fresh clone needs `pod install` (or `bundle exec pod install` with bundler) and a rebuild before reminders work on a device.

## Privacy

BudgetTrail stores all data locally on your device using AsyncStorage. Nothing is sent to a server, and the app works entirely offline. The export/import feature only writes to a file you explicitly choose to save or open — the app never transmits data anywhere. See [`docs/privacy.html`](docs/privacy.html) for the full privacy policy.

## License

MIT &copy; Joey Hissong. See [`LICENSE`](LICENSE) for details.

## Learn more about React Native

- [React Native Website](https://reactnative.dev)
- [Environment Setup](https://reactnative.dev/docs/environment-setup)
- [Learn the Basics](https://reactnative.dev/docs/getting-started)
- [Fast Refresh](https://reactnative.dev/docs/fast-refresh) — how `App.tsx` changes show up live while developing
- [Troubleshooting](https://reactnative.dev/docs/troubleshooting)
