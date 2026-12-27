---
name: mobile-testing-kit
description: "Use when writing or fixing React Native or Expo tests: Jest setup, component tests, module mocks and Maestro flows on a simulator or emulator."
---
# Mobile app testing kit

Read when: you are adding or repairing tests in a React Native or Expo app.

## Pick the layer

| What can break | Test with |
|---|---|
| plain logic | Jest, no rendering |
| screen states, input, conditional UI | component test (React Native Testing Library) |
| native modules, permissions, deep links, navigation on a real screen | device flow (Maestro) |

Component tests run in Node and never execute iOS or Android code. A green suite with a mocked camera, storage or push module says nothing about the real one. Give each native feature you ship at least one device flow, run against a release build.

## Jest setup in Expo

```text
npx expo install jest-expo jest @testing-library/react-native --dev
npm install -D test-renderer
```

- Set `"preset": "jest-expo"` under `jest` in `package.json`. TypeScript: also install `@types/jest` and add `jest` to `compilerOptions.types`.
- The documented script runs `jest --watchAll`. In CI, run `jest --ci` without a watch flag, or the job waits until it times out.
- A syntax error from inside `node_modules` usually means that package ships untranspiled code. Add it to the allowed list in `transformIgnorePatterns`, starting from the pattern in the Expo unit testing guide for your package manager.
- With Expo Router, keep test files out of the `app` directory: every file there is read as a route or layout.
- Expo SDK 58 and later: `jest-expo` needs Jest 30.
- `react-test-renderer` is deprecated. Remove it; Testing Library 14 uses `test-renderer` in its place. Take the 1.x line that matches your React 19 minor.
- Testing Library 14 needs React 19 and React Native 0.78 or later. Apps on React 18 stay on version 13, without `test-renderer`.

## Component tests

- Testing Library 14 made `render`, `renderHook`, `rerender`, `unmount`, `fireEvent` and `act` async. Await each one. Older examples that do not will query before the update has run.
- Query by role, label or text first; `testID` last.
- Prefer `userEvent` to `fireEvent`: `const user = userEvent.setup()`, then `await user.press(...)` or `await user.type(...)`. `fireEvent.press` only calls `onPress`; `user.press` runs the whole press sequence.
- `user.type` appends to the existing text. Call `user.clear` first to replace it.
- A real `press` takes at least 130 ms and a long press 500 ms. Jest fake timers cut that wait.
- For content that appears later, `await screen.findByText(...)`. Do not sleep.
- Assert what is on screen, not props or state.
- Keep snapshots small. A large one gets updated without being read.

## Module mocks

- A mock for an installed package goes in `__mocks__` beside `node_modules` (or in your configured `roots`) and applies with no `jest.mock` call. So one forgotten file can silently fake a module in every test.
- A mock for your own file goes in `__mocks__` beside that file and applies only after `jest.mock` with its path.
- A `jest.mock` factory replaces the whole module: exports you leave out become `undefined`, often reported as an invalid element type. Keep the rest:

```ts
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
}));
```

- Do not mock all of `react-native`. Mock the one internal path or your own wrapper around it.
- Put a thin wrapper around each native SDK and mock the wrapper. When the SDK changes, one mock changes.

## Device flows with Maestro

A flow is a YAML file: the app id, a `---` line, then commands.

```yaml
appId: com.example.app
---
- launchApp:
    clearState: true
- tapOn:
    id: "email_input"
- inputText: "test@example.com"
- tapOn:
    id: "submit_button"
- assertVisible: "Welcome"
```

Run it with:

```text
maestro test flow.yaml
```

- Target elements by `testID` (`id` in the flow). Visible text changes with copy and language.
- `launchApp` grants all permissions by default, so the denied path is never seen. Set `permissions` to deny and write that flow too.
- `clearState` does not cover the iOS Keychain; add `clearKeychain: true` when a saved login must not survive.
- `assertVisible` and `assertNotVisible` already wait. For slow work use `extendedWaitUntil` with `visible` and a `timeout` in milliseconds. Raise it for that step only.
- Expo Go: `launchApp` cannot start your app by its own id. Use `openLink` with the development URL, or test a real build.
- On iOS, if a nested button cannot be found or tapped, set `accessible={false}` on the outer container and `accessible={true}` on the inner one.
- Use a test account and a test backend. A flow that signs up or pays does it for real.

## Keep manual, on a real device

- Real camera and sensor input.
- Push delivery from your backend to the phone.
- Biometric prompts with a real face or finger.
- Screen reader use, start to finish.
- Speed and feel on a low-end phone.
- Store purchase flows, with a test purchase account.
