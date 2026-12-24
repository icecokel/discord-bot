const mockGenerateText = jest.fn();
const mockRegister = jest.fn();
jest.mock("../src/core/ai", () => ({ aiService: { generateText: (...args) => mockGenerateText(...args) } }));
jest.mock("../src/core/admin-middleware", () => ({ registerAdminCommand: (...args) => mockRegister(...args) }));

require("../src/features/admin/commands/admin-ai");
const [name, handler] = mockRegister.mock.calls[0];

const ask = async (answer) => {
  mockGenerateText.mockResolvedValue(answer);
  const edit = jest.fn();
  const send = jest.fn();
  await handler({ reply: jest.fn().mockResolvedValue({ edit }), channel: { send } }, ["질문"]);
  return [...edit.mock.calls, ...send.mock.calls].map(([content]) => content);
};

test("keeps line breaks when a long answer is split", async () => {
  const answer = `첫 줄\n둘째 줄\n\n${"가".repeat(1_950)}\n마지막 줄`;
  const messages = await ask(answer);
  expect(name).toBe("질문");
  expect(messages).toHaveLength(2);
  expect(messages.join("")).toBe(answer);
  for (const message of messages) expect(message.length).toBeLessThanOrEqual(1_900);
});

test("sends a short answer as one message", async () => {
  expect(await ask("짧은\n답변")).toEqual(["짧은\n답변"]);
});
