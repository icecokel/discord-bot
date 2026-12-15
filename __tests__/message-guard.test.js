const { ChannelType } = require("discord.js");
const {
  shouldProcessMessage,
  shouldProcessNaturalLanguageMessage,
} = require("../src/core/message-guard");

const createMessage = ({
  bot = false,
  userId = "owner-id",
  channelType = ChannelType.DM,
} = {}) => ({
  author: {
    bot,
    id: userId,
  },
  channel: {
    type: channelType,
  },
});

describe("message guard", () => {
  test("processes messages from people and ignores bots", () => {
    expect(shouldProcessMessage(createMessage())).toBe(true);
    expect(shouldProcessMessage(createMessage({ bot: true }))).toBe(false);
  });

  test("allows natural language handling only in admin DM", () => {
    expect(
      shouldProcessNaturalLanguageMessage(createMessage(), "owner-id"),
    ).toBe(true);
    expect(
      shouldProcessNaturalLanguageMessage(
        createMessage({ userId: "other-id" }),
        "owner-id",
      ),
    ).toBe(false);
    expect(
      shouldProcessNaturalLanguageMessage(
        createMessage({ channelType: ChannelType.GuildText }),
        "owner-id",
      ),
    ).toBe(false);
    expect(shouldProcessNaturalLanguageMessage(createMessage())).toBe(false);
  });
});
