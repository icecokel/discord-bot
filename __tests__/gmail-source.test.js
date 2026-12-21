const { findTextPart, toSnippet, gmailMessageUrl, htmlToText, listAttachmentNames } = require("../src/features/gmail/gmail-source");

test("parses message structure, previews and links", () => {
  const structure = { type: "multipart/mixed", childNodes: [
    { type: "multipart/alternative", childNodes: [{ part: "1.1", type: "text/plain" }, { part: "1.2", type: "text/html" }] },
    { part: "2", type: "text/plain", disposition: "attachment" },
  ] };
  expect(findTextPart(structure, "text/plain")).toBe("1.1");
  expect(findTextPart(structure, "text/html")).toBe("1.2");
  expect(findTextPart({ type: "text/plain" }, "text/plain")).toBe("1");
  expect(toSnippet("<style>p{}</style><p>안녕&nbsp;하세요</p>", true)).toBe("안녕 하세요");
  expect(toSnippet("a".repeat(300))).toHaveLength(181);
  expect(toSnippet("[image: Google] 확인 <https://accounts.google.com/x?y=1> 또는 https://a.b/c 참고")).toBe("확인 또는 참고");
  expect(gmailMessageUrl("me@gmail.com", "255")).toBe("https://mail.google.com/mail/u/me%40gmail.com/#all/ff");
  expect(gmailMessageUrl("me@gmail.com", undefined)).toBeUndefined();
});

test("converts HTML bodies to readable text and lists attachments", () => {
  expect(htmlToText("<div>첫 줄</div><p>둘째&nbsp;줄<br>셋째</p><script>x()</script>")).toBe("첫 줄\n둘째 줄\n셋째");
  expect(listAttachmentNames({ type: "multipart/mixed", childNodes: [
    { part: "1", type: "text/plain" },
    { part: "2", type: "application/pdf", disposition: "attachment", dispositionParameters: { filename: "영수증.pdf" } },
    { part: "3", type: "image/png", parameters: { name: "logo.png" } },
  ] })).toEqual(["영수증.pdf", "logo.png"]);
});
