const mockLaunch = jest.fn();
jest.mock("playwright", () => ({ chromium: { launch: (...args) => mockLaunch(...args) } }));
const { fetchXProfile, readXArticles } = require("../src/features/x-monitor/x-profile-source");
let page, close, rows, loading;
const row = (id, pinned = false) => ({ id, text: `post ${id}`, textComplete: true, pinned });
beforeEach(() => {
  jest.clearAllMocks();
  rows = [row("101"), row("100"), row("99")];
  loading = 0;
  page = {
    goto: jest.fn().mockResolvedValue({ status: () => 200 }),
    setDefaultTimeout: jest.fn(),
    locator: jest.fn((selector) => ({ first: () => ({ waitFor: async () => {} }), count: async () => selector.includes("progressbar") ? loading : 0 })),
    evaluate: jest.fn(async (fn) => fn === readXArticles ? rows : undefined),
    waitForTimeout: jest.fn(),
    url: () => "https://x.com/thsottiaux",
  };
  close = jest.fn().mockResolvedValue(undefined);
  mockLaunch.mockResolvedValue({ newContext: async () => ({ newPage: async () => page }), close });
});
test("collects through checkpoint and always closes Chromium", async () => {
  const result = await fetchXProfile("100");
  expect(result.complete).toBe(true);
  expect(result.posts.map(p => p.id)).toEqual(["101", "100", "99"]);
  expect(close).toHaveBeenCalledTimes(1);
});
test("403 cannot become a successful empty crawl", async () => {
  page.goto.mockResolvedValue({ status: () => 403 });
  await expect(fetchXProfile()).rejects.toThrow("blocked");
  expect(close).toHaveBeenCalledTimes(1);
});
test("a redirect cannot be mistaken for the target profile", async () => {
  page.url = () => "https://x.com/home";
  await expect(fetchXProfile()).rejects.toThrow("다른 페이지");
  expect(close).toHaveBeenCalledTimes(1);
});
test("empty or changed DOM fails closed and closes the browser", async () => {
  rows = [];
  await expect(fetchXProfile()).rejects.toThrow("0건");
  page.evaluate.mockRejectedValue(new Error("selector changed"));
  await expect(fetchXProfile()).rejects.toThrow("DOM");
  expect(close).toHaveBeenCalledTimes(2);
});
test("a loader does not invalidate a successfully read initial window", async () => {
  loading = 1;
  expect((await fetchXProfile()).complete).toBe(true);
  expect(close).toHaveBeenCalledTimes(1);
});
test("missing checkpoint is reported as a coverage gap", async () => {
  expect((await fetchXProfile("98")).complete).toBe(false);
});
test("a pinned old post alone cannot short-circuit the crawl", async () => {
  rows = [row("90", true), row("101"), row("102")];
  expect((await fetchXProfile("100")).complete).toBe(false);
  expect(page.waitForTimeout).toHaveBeenCalled();
});
test("successful detail reads preserve expanded text", async () => {
  rows[0].textComplete = false;
  page.goto.mockImplementation(async (url) => {
    if (url.endsWith("/status/101")) rows = [{ ...row("101"), text: "expanded full post" }];
    return { status: () => 200 };
  });
  const result = await fetchXProfile("100");
  expect(result.posts[0]).toMatchObject({ text: "expanded full post", textComplete: true });
});

test("initial collection also reads the full text of truncated posts", async () => {
  rows[0].textComplete = false;
  page.goto.mockImplementation(async (url) => {
    if (url.endsWith("/status/101")) rows = [{ ...row("101"), text: "expanded initial post" }];
    return { status: () => 200 };
  });
  const result = await fetchXProfile();
  expect(result.posts[0]).toMatchObject({ text: "expanded initial post", textComplete: true });
  expect(result.complete).toBe(true);
});
test("headed is the default and headless must be explicitly selected", async () => {
  const previous = process.env.X_MONITOR_HEADLESS;
  try {
    delete process.env.X_MONITOR_HEADLESS;
    await fetchXProfile();
    expect(mockLaunch).toHaveBeenLastCalledWith(expect.objectContaining({ headless: false, timeout: 30000 }));
    process.env.X_MONITOR_HEADLESS = "true";
    await fetchXProfile();
    expect(mockLaunch).toHaveBeenLastCalledWith(expect.objectContaining({ headless: true, timeout: 30000 }));
  } finally {
    if (previous === undefined) delete process.env.X_MONITOR_HEADLESS;
    else process.env.X_MONITOR_HEADLESS = previous;
  }
});
test("runs Chromium in its sandbox and never hands it the bot's tokens", async () => {
  const previous = process.env.DISCORD_BOT_TOKEN;
  process.env.DISCORD_BOT_TOKEN = "secret-token";
  try {
    await fetchXProfile();
  } finally {
    if (previous === undefined) delete process.env.DISCORD_BOT_TOKEN;
    else process.env.DISCORD_BOT_TOKEN = previous;
  }
  expect(mockLaunch).toHaveBeenCalledTimes(1);
  const [{ chromiumSandbox, env }] = mockLaunch.mock.calls[0];
  expect(chromiumSandbox).toBe(true);
  expect(env.PATH).toBe(process.env.PATH);
  expect(JSON.stringify(env)).not.toContain("secret-token");
});
test("falls back with a warning only when the server cannot sandbox", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  mockLaunch.mockRejectedValueOnce(new Error("browserType.launch: Chromium sandboxing failed!"));
  expect((await fetchXProfile()).complete).toBe(true);
  expect(mockLaunch.mock.calls.map(([options]) => options.chromiumSandbox)).toEqual([true, false]);
  expect(warn).toHaveBeenCalledTimes(1);

  mockLaunch.mockClear();
  mockLaunch.mockRejectedValueOnce(new Error("Executable doesn't exist"));
  await expect(fetchXProfile()).rejects.toThrow("Executable");
  expect(mockLaunch).toHaveBeenCalledTimes(1);
  warn.mockRestore();
});
