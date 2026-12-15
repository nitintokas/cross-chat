import { splitMessage } from "./mentions";

const bob = { user_id: "u-bob", username: "bob" };

describe("splitMessage", () => {
  it("returns one text part when there are no tags", () => {
    expect(splitMessage("hello world", [])).toEqual([{ kind: "text", text: "hello world" }]);
  });

  it("returns nothing for empty text", () => {
    expect(splitMessage("", [bob])).toEqual([]);
  });

  it("splits out a tag that is in the message mentions", () => {
    expect(splitMessage("hi @bob there", [bob])).toEqual([
      { kind: "text", text: "hi " },
      { kind: "mention", text: "@bob", userId: "u-bob" },
      { kind: "text", text: " there" },
    ]);
  });

  it("highlights every occurrence and keeps the typed case", () => {
    expect(splitMessage("@bob and @BOB", [bob])).toEqual([
      { kind: "mention", text: "@bob", userId: "u-bob" },
      { kind: "text", text: " and " },
      { kind: "mention", text: "@BOB", userId: "u-bob" },
    ]);
  });

  it("ignores @names that are not stored mentions", () => {
    expect(splitMessage("hi @carol", [bob])).toEqual([{ kind: "text", text: "hi @carol" }]);
  });

  it("does not match a longer name that starts with a tagged name", () => {
    expect(splitMessage("hi @bobby", [bob])).toEqual([{ kind: "text", text: "hi @bobby" }]);
  });

  it("does not treat an email address as a tag", () => {
    expect(splitMessage("mail x@bob.com", [bob])).toEqual([{ kind: "text", text: "mail x@bob.com" }]);
  });

  it("allows punctuation right after a tag", () => {
    expect(splitMessage("thanks @bob!", [bob])).toEqual([
      { kind: "text", text: "thanks " },
      { kind: "mention", text: "@bob", userId: "u-bob" },
      { kind: "text", text: "!" },
    ]);
  });
});
