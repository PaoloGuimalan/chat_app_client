const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const ts = require("typescript");
const React = require("react");
const { JSDOM } = require("jsdom");

const dom = new JSDOM("<html><body></body></html>");
Object.assign(global, { window: dom.window, document: dom.window.document });
Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
const auth = { user: { entity_id: "viewer", userID: "account", username: "viewer" } };
const requests = [];
const observers = new Set();
global.IntersectionObserver = class {
  constructor(callback) {
    this.callback = callback;
  }
  observe(target) {
    this.target = target;
    observers.add(this);
  }
  disconnect() {
    observers.delete(this);
  }
};
const seeFooter = () => act(() => {
  for (const observer of [...observers]) {
    observer.callback([{ target: observer.target, isIntersecting: true }]);
  }
});

Module._extensions[".tsx"] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, filename,
);
const originalLoad = Module._load;
const plain = ({ children }) => React.createElement("div", null, children);
const button = ({ children, onClick }) => React.createElement("button", { onClick }, children);
Module._load = function (name, parent, isMain) {
  if (name === "react-redux") return { useSelector: selector => selector({ authentication: auth }) };
  if (name === "@/reusables/hooks/requests") {
    return { GetFeedRequest: params => new Promise((resolve, reject) => requests.push({ params, resolve, reject })) };
  }
  if (name === "@/redux/actions/states") return { postsliststate: { results: [], next: null } };
  if (name === "@/reusables/design") return { Card: plain, Btn: button, Icon: () => null, useTheme: () => ({ theme: "light" }) };
  if (name === "@/reusables/design/primitives2") return { Avatar: () => null };
  if (name === "@/reusables/hooks/reusable") return { getActiveAvatar: () => ({}) };
  if (name === "@/app/reusables/ProfileComposerContent") return { __esModule: true, default: () => null };
  if (name === "../profile/user/PostItem") return { __esModule: true, default: ({ mp }) => React.createElement("span", null, mp.post_id) };
  if (name.includes("Banner") || name.includes("MomentsBoard") || name.includes("PostItemLoader")) {
    return { __esModule: true, default: () => null };
  }
  if (name === "@/app/widgets/modals/CreatePost/NewPostModal") return {};
  if (name === "@/reusables/hooks/studio") return {};
  return originalLoad.call(this, name, parent, isMain);
};

const { act, cleanup, fireEvent, render } = require("@testing-library/react");
const Feed = require("../src/app/tabs/feed/Feed.tsx").default;
const page = (ids = [], next = null) => ({ results: ids.map(post_id => ({ post_id })), next });
afterEach(() => {
  cleanup();
  requests.length = 0;
});

test("empty Home has no pagination footer even if a legacy response says more is available", async () => {
  const screen = render(React.createElement(Feed));
  await act(async () => requests[0].resolve(page([], true)));
  assert.ok(screen.getByText("You're all caught up!"));
  seeFooter();
  assert.equal(requests.length, 1);
  assert.equal(screen.container.querySelector(".cl-spin"), null);
  assert.equal(screen.queryByRole("status", { name: "Loading more posts" }), null);
});

test("Home follows the cursor and shows the spinner only during a load-more request", async () => {
  const screen = render(React.createElement(Feed));
  await act(async () => requests[0].resolve(page(["First post"], "next-token")));
  assert.ok(screen.getByText("First post"));
  assert.equal(observers.size, 1);
  assert.equal(screen.queryByRole("status", { name: "Loading more posts" }), null);
  seeFooter();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].params.cursor, "next-token");
  assert.ok(screen.getByRole("status", { name: "Loading more posts" }));
  seeFooter();
  assert.equal(requests.length, 2);
  await act(async () => requests[1].resolve(page(["First post", "Second post"])));
  assert.ok(screen.getByText("First post"));
  assert.ok(screen.getByText("Second post"));
  assert.equal(screen.queryByRole("status", { name: "Loading more posts" }), null);
  seeFooter();
  assert.equal(requests.length, 2);
});

test("a failed page can retry its cursor and Home refresh ignores stale results", async () => {
  const screen = render(React.createElement(Feed));
  await act(async () => requests[0].resolve(page(["First post"], "next-token")));
  seeFooter();
  assert.equal(requests.length, 2);
  await act(async () => requests[1].reject(new Error("Offline")));
  assert.equal(screen.queryByRole("status", { name: "Loading more posts" }), null);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  assert.equal(requests[2].params.cursor, "next-token");
  act(() => window.dispatchEvent(new window.CustomEvent("broadcast_reload_feed", { detail: true })));
  assert.equal(requests[3].params.cursor, null);
  await act(async () => requests[3].resolve(page(["Fresh post"])));
  await act(async () => requests[2].resolve(page(["Stale post"])));
  assert.ok(screen.getByText("Fresh post"));
  assert.equal(screen.queryByText("Stale post"), null);
  assert.equal(screen.queryByText("First post"), null);
});

