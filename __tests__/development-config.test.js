const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("npm run dev starts the bot entry point, not an empty ts-node REPL", () => {
  const { exec, ignore } = JSON.parse(read("nodemon.json"));
  const [runner, entry] = exec.split(" ");
  expect(runner).toBe("ts-node");
  expect(fs.existsSync(path.join(root, entry))).toBe(true);
  // The bot writes its state into src/data in development; watching it would restart the bot forever.
  expect(ignore).toContain("src/data/**");
});

test("every runtime state file under src/data is ignored without listing it by name", () => {
  const rules = read(".gitignore").split("\n");
  expect(rules).toContain("src/data/*");
  expect(rules.filter((rule) => rule.startsWith("!src/data/"))).toEqual(["!src/data/kma-data.json"]);
});
