import { expect, Page, test } from "@playwright/test";

const PASSWORD = "correct-horse-battery";
const run = Date.now().toString(36);
let counter = 0;
const unique = (base: string) => `${base}_${run}${counter++}`.slice(0, 32);

async function signUp(page: Page, username: string) {
  await page.goto("/signup");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Email").fill(`${username}@example.com`);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/chat$/);
}

async function createChannel(page: Page, name: string) {
  await page.getByRole("button", { name: "Create channel" }).click();
  await page.getByLabel("Channel name").fill(name);
  await page.getByRole("dialog").getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

async function send(page: Page, text: string) {
  const box = page.getByRole("textbox", { name: "Message", exact: true });
  await box.fill(text);
  await page.getByRole("button", { name: "Send" }).click();
  // The composer empties once the server accepted the message. Wait, so the next send is not wiped.
  await expect(box).toHaveValue("");
}

test("signup, login, and logout", async ({ page }) => {
  const user = unique("sess");
  await signUp(page, user);
  await expect(page.getByText(user, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  // The old session is gone: the chat is no longer reachable.
  await page.goto("/chat");
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel("Username").fill(user);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText("Invalid username or password");

  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/chat$/);
});

test("a logged-out visitor is sent to login", async ({ page }) => {
  await page.goto("/chat/anything");
  await expect(page).toHaveURL(/\/login$/);
});

test("channels: create, post, tag, edit, leave, and join again", async ({ browser }) => {
  const alice = unique("alice");
  const bob = unique("bob");
  const channel = unique("room");

  const bobContext = await browser.newContext();
  const bobPage = await bobContext.newPage();
  await signUp(bobPage, bob);

  const aliceContext = await browser.newContext();
  const alicePage = await aliceContext.newPage();
  await signUp(alicePage, alice);
  await createChannel(alicePage, channel);

  // Bob sees the channel under "Other channels", with a Join action and no messages.
  await bobPage.reload();
  await bobPage.getByRole("list", { name: "Other channels" }).getByRole("link", { name: channel }).click();
  await expect(bobPage.getByRole("button", { name: "Join channel" })).toBeVisible();
  await expect(bobPage.getByRole("textbox")).toHaveCount(0);
  await bobPage.getByRole("button", { name: "Join channel" }).click();
  await expect(bobPage.getByRole("textbox", { name: "Message", exact: true })).toBeVisible();
  await expect(bobPage.getByRole("list", { name: "Your channels" }).getByRole("link", { name: channel })).toBeVisible();

  // Alice posts and tags Bob; Bob sees it live, with the tag highlighted.
  const box = alicePage.getByRole("textbox", { name: "Message", exact: true });
  await box.pressSequentially(`hello @${bob.slice(0, 5)}`);
  await alicePage.getByRole("option", { name: new RegExp(`@${bob}`) }).click();
  await box.pressSequentially("welcome");
  await box.press("Enter");
  const live = bobPage.getByRole("article").filter({ hasText: "welcome" });
  await expect(live).toBeVisible();
  await expect(live.locator(".tag")).toHaveText(`@${bob}`);

  // Alice edits her message; Bob sees it marked as edited.
  const mine = alicePage.getByRole("article").filter({ hasText: "welcome" });
  await mine.hover();
  await mine.getByRole("button", { name: "Edit message" }).click();
  const editor = alicePage.getByRole("textbox", { name: "Edit message" });
  await editor.fill(`hello @${bob} welcome aboard`);
  await alicePage.getByRole("button", { name: "Save" }).click();
  await expect(bobPage.getByRole("article").filter({ hasText: "welcome aboard" })).toContainText("(edited)");

  // Bob leaves: he can no longer read, and the tag stays for Alice.
  await bobPage.getByRole("button", { name: "Leave channel" }).click();
  await bobPage.getByRole("dialog").getByRole("button", { name: "Leave", exact: true }).click();
  await expect(bobPage.getByRole("button", { name: "Join channel" })).toBeVisible();
  await expect(alicePage.getByRole("article").filter({ hasText: "welcome aboard" }).locator(".tag")).toHaveText(`@${bob}`);

  // Rejoining shows the full history.
  await bobPage.getByRole("button", { name: "Join channel" }).click();
  await expect(bobPage.getByRole("article").filter({ hasText: "welcome aboard" })).toBeVisible();

  await aliceContext.close();
  await bobContext.close();
});

test("older messages load when scrolling up", async ({ page }) => {
  const user = unique("pager");
  await signUp(page, user);
  await createChannel(page, unique("history"));
  const id = page.url().split("/").pop()!;

  for (let n = 1; n <= 70; n++) {
    const response = await page.request.post(`/api/conversations/${id}/messages`, { data: { text: `message number ${n}` } });
    expect(response.ok()).toBeTruthy();
  }
  await page.reload();

  const scroller = page.getByTestId("message-scroll");
  await expect(page.getByText("message number 70", { exact: true })).toBeVisible();
  await expect(page.getByText("message number 1", { exact: true })).toHaveCount(0);

  // Keep scrolling to the top until the beginning of the history is reached.
  await expect(async () => {
    await scroller.evaluate((el) => (el.scrollTop = 0));
    await expect(page.getByText(/beginning of this conversation/)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });

  await expect(page.getByText("message number 1", { exact: true })).toHaveCount(1);
  await expect(page.getByRole("article")).toHaveCount(70);
});

test("search finds messages in joined channels only", async ({ browser }) => {
  const alice = unique("seeker");
  const other = unique("outsider");
  const channel = unique("finds");
  const word = `zebra${run}`;

  const aliceContext = await browser.newContext();
  const alicePage = await aliceContext.newPage();
  await signUp(alicePage, alice);
  await createChannel(alicePage, channel);
  await send(alicePage, `the ${word} crossed`);
  await expect(alicePage.getByText(`the ${word} crossed`)).toBeVisible();

  await alicePage.getByRole("button", { name: "Search messages" }).click();
  await alicePage.getByRole("textbox", { name: "Search messages" }).fill(word);
  const hit = alicePage.getByRole("dialog").getByRole("button", { name: new RegExp(`${word} crossed`) });
  await expect(hit).toBeVisible();
  await expect(hit).toContainText(`#${channel}`);

  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await signUp(otherPage, other);
  await otherPage.getByRole("button", { name: "Search messages" }).click();
  await otherPage.getByRole("textbox", { name: "Search messages" }).fill(word);
  await expect(otherPage.getByText(/no messages match/i)).toBeVisible();

  await alicePage.keyboard.press("Escape");
  await alicePage.getByRole("button", { name: "Leave channel" }).click();
  await alicePage.getByRole("dialog").getByRole("button", { name: "Leave", exact: true }).click();
  await alicePage.getByRole("button", { name: "Search messages" }).click();
  await alicePage.getByRole("textbox", { name: "Search messages" }).fill(word);
  await expect(alicePage.getByText(/no messages match/i)).toBeVisible();

  await aliceContext.close();
  await otherContext.close();
});

test("direct messages are live and private", async ({ browser }) => {
  const alice = unique("dmann");
  const bob = unique("dmbob");
  const aliceContext = await browser.newContext();
  const bobContext = await browser.newContext();
  const alicePage = await aliceContext.newPage();
  const bobPage = await bobContext.newPage();
  await signUp(bobPage, bob);
  await signUp(alicePage, alice);

  await alicePage.getByRole("button", { name: "New direct message" }).click();
  await alicePage.getByLabel("Find a person").fill(bob);
  await alicePage.getByRole("dialog").getByRole("button", { name: bob }).click();
  await expect(alicePage.getByRole("heading", { name: bob })).toBeVisible();

  await send(alicePage, "psst, just between us");
  // Bob's sidebar gets the conversation live, and the message arrives without a reload.
  await bobPage.getByRole("list", { name: "Direct messages" }).getByRole("link", { name: alice }).click();
  await expect(bobPage.getByText("psst, just between us")).toBeVisible();
  await expect(bobPage.getByRole("textbox", { name: "Message", exact: true })).toBeVisible();
  await expect(bobPage.getByRole("button", { name: /leave/i })).toHaveCount(0);

  await send(bobPage, "got it");
  await expect(alicePage.getByText("got it")).toBeVisible();

  await aliceContext.close();
  await bobContext.close();
});

test("unread: badge, toast, tab title, and clearing on open", async ({ browser }) => {
  const alice = unique("alice");
  const bob = unique("bob");
  const shared = unique("room");
  const bobOwn = unique("mine");

  const aliceContext = await browser.newContext();
  const alicePage = await aliceContext.newPage();
  await signUp(alicePage, alice);
  await createChannel(alicePage, shared);

  const bobContext = await browser.newContext();
  const bobPage = await bobContext.newPage();
  await signUp(bobPage, bob);
  await bobPage.getByRole("list", { name: "Other channels" }).getByRole("link", { name: shared }).click();
  await bobPage.getByRole("button", { name: "Join channel" }).click();
  await expect(bobPage.getByRole("textbox", { name: "Message", exact: true })).toBeVisible();

  // Bob moves to a different conversation, so the shared channel is not open for him.
  await createChannel(bobPage, bobOwn);
  const sharedLink = bobPage.getByRole("list", { name: "Your channels" }).getByRole("link", { name: new RegExp(`^${shared}`) });
  await expect(sharedLink).not.toHaveAttribute("data-unread", "true");

  // Alice posts twice: Bob sees the counter, a toast, and the tab title.
  await send(alicePage, "first from alice");
  await send(alicePage, "second from alice");
  await expect(sharedLink).toHaveAttribute("data-unread", "true");
  await expect(sharedLink.getByLabel("2 unread messages")).toBeVisible();
  await expect(bobPage.getByRole("status").filter({ hasText: "second from alice" })).toContainText(`${alice} in #${shared}`);
  await expect(bobPage).toHaveTitle("(2) Cross Chat");
  // Alice's own messages never count for her.
  await expect(alicePage.getByRole("list", { name: "Your channels" }).getByRole("link", { name: shared })).not.toHaveAttribute("data-unread", "true");

  // A reload keeps the count, because it lives on the server.
  await bobPage.reload();
  await expect(sharedLink.getByLabel("2 unread messages")).toBeVisible();

  // Opening the channel clears the highlight, the counter, and the title.
  await sharedLink.click();
  await expect(bobPage.getByRole("article").filter({ hasText: "second from alice" })).toBeVisible();
  await expect(sharedLink).not.toHaveAttribute("data-unread", "true");
  await expect(bobPage.getByLabel(/unread messages?$/)).toHaveCount(0);
  await expect(bobPage).toHaveTitle("Cross Chat");

  // Still cleared after a reload.
  await bobPage.reload();
  await expect(bobPage.getByRole("article").filter({ hasText: "second from alice" })).toBeVisible();
  await expect(bobPage.getByLabel(/unread messages?$/)).toHaveCount(0);

  // A message while Bob is looking at the channel is not counted and gives no toast.
  await send(alicePage, "third from alice");
  await expect(bobPage.getByRole("article").filter({ hasText: "third from alice" })).toBeVisible();
  await expect(bobPage.getByLabel(/unread messages?$/)).toHaveCount(0);
  await expect(bobPage.getByRole("status")).toHaveCount(0);

  await aliceContext.close();
  await bobContext.close();
});

test("unread: a direct message highlights the sender and clears on open", async ({ browser }) => {
  const alice = unique("alice");
  const bob = unique("bob");

  const bobContext = await browser.newContext();
  const bobPage = await bobContext.newPage();
  await signUp(bobPage, bob);

  const aliceContext = await browser.newContext();
  const alicePage = await aliceContext.newPage();
  await signUp(alicePage, alice);
  await alicePage.getByRole("button", { name: "New direct message" }).click();
  await alicePage.getByLabel("Find a person").fill(bob);
  await alicePage.getByRole("dialog").getByRole("button", { name: bob }).click();
  await expect(alicePage.getByRole("heading", { name: bob })).toBeVisible();
  await send(alicePage, "psst, bob");

  const dmLink = bobPage.getByRole("list", { name: "Direct messages" }).getByRole("link", { name: new RegExp(`^${alice}`) });
  await expect(dmLink.getByLabel("1 unread message")).toBeVisible();
  await expect(bobPage.getByRole("status").filter({ hasText: "psst, bob" })).toContainText(alice);

  await bobPage.getByRole("status").filter({ hasText: "psst, bob" }).getByRole("button", { name: new RegExp(alice) }).click();
  await expect(bobPage.getByRole("article").filter({ hasText: "psst, bob" })).toBeVisible();
  await expect(dmLink).not.toHaveAttribute("data-unread", "true");

  await aliceContext.close();
  await bobContext.close();
});
