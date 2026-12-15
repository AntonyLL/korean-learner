import { expect, test } from "@playwright/test";
import {
  ask, askMsg, btn, bubbles, calls, chat, desktop, explainPrefix, fail, field, historyName,
  lastReply, messages, mobile, modeBar, modeGroup, open, opened, practice, push, radio, read,
  reply, send, speechEvent, speechLog, startChat,
} from "./app";
import { delta, finish, start, textEnd, textStart } from "./stream";

test.describe("M1 矮视口键盘弹出切换条可见", () => {
  test.use({ ...mobile, viewport: { width: 844, height: 360 } });

  test("M1 矮视口聚焦输入框时切换条保持可见", async ({ page }) => {
    await open(page);
    const input = field(page);
    await input.tap();
    await expect(input).toBeFocused();
    await expect(page.locator(".topbar")).toBeHidden();
    for (const item of [modeBar(page), radio(page, "实战"), radio(page, "答疑")]) {
      await expect(item).toBeVisible();
      await expect(item).toBeInViewport({ ratio: 1 });
    }
  });
});

test("M1 输入区最上方常驻 42 像素切换条，靠左为实战和答疑两段切换", async ({ page }) => {
  await open(page);
  const bar = modeBar(page);
  const group = modeGroup(page);
  await expect(bar).toBeVisible();
  await expect(group).toBeVisible();
  const radios = group.getByRole("radio");
  await expect(radios).toHaveText(["实战", "答疑"]);
  const barBox = (await bar.boundingBox())!;
  const groupBox = (await group.boundingBox())!;
  const innerBox = (await page.locator(".mode-bar-inner").boundingBox())!;
  const composerBox = (await page.locator(".composer-area").boundingBox())!;
  expect(Math.abs(barBox.height - 42)).toBeLessThanOrEqual(1);
  expect(barBox.y + barBox.height).toBeLessThanOrEqual(composerBox.y + 1);
  expect(groupBox.x - innerBox.x).toBeLessThan(innerBox.x + innerBox.width - (groupBox.x + groupBox.width));
});

test("M2 切换用法不改记录与草稿，生成中可切且仅影响下一条，方向键可切换", async ({ page }) => {
  await open(page);
  await ask(page, "你好", "안녕하세요.");
  const snapshot = await page.locator(".messages").innerText();
  await field(page).fill("还没发出去的草稿");

  const practiceRadio = radio(page, "实战");
  const askRadio = radio(page, "答疑");
  await askRadio.click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
  await expect(askRadio).toHaveAttribute("aria-checked", "true");
  await expect(practiceRadio).toHaveAttribute("aria-checked", "false");
  expect(await page.locator(".messages").innerText()).toBe(snapshot);
  await expect(field(page)).toHaveValue("还没发出去的草稿");

  await practiceRadio.click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
  expect(await page.locator(".messages").innerText()).toBe(snapshot);
  await expect(field(page)).toHaveValue("还没发出去的草稿");

  await practiceRadio.focus();
  await page.keyboard.press("ArrowRight");
  await expect(askRadio).toHaveAttribute("aria-checked", "true");
  await expect(askRadio).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(practiceRadio).toHaveAttribute("aria-checked", "true");
  await expect(practiceRadio).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(askRadio).toHaveAttribute("aria-checked", "true");
  await expect(askRadio).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(practiceRadio).toHaveAttribute("aria-checked", "true");
  await expect(practiceRadio).toBeFocused();

  await send(page, "早上好");
  await push(page, start, textStart(), delta("좋은 아침이에요."));
  await askRadio.click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
  await expect(btn(page, "停止生成")).toBeVisible();
  expect((await calls(page)).at(-1)?.aborted).toBe(false);
  await push(page, ...textEnd(), ...finish());
  await expect(btn(page, "发送")).toBeVisible();
  await expect(lastReply(page).locator("button.explain")).toBeVisible();

  await send(page, "这个词怎么用");
  await push(page, start, textStart(), delta("안녕하세요."));
  expect((await messages(page)).at(-1)).toEqual(askMsg("这个词怎么用"));
  await practiceRadio.click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
  await push(page, ...textEnd(), ...finish());
  await expect(btn(page, "发送")).toBeVisible();
  await expect(lastReply(page).locator("button.explain")).toHaveCount(0);

  await ask(page, "晚安", "잘 자요.");
  expect((await messages(page)).at(-1)).toEqual(practice("晚安"));
});

test("M3 首次默认实战，刷新停在上次用法，新对话保持用法并退出进行中的对话", async ({ page }) => {
  await open(page);
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
  await expect(radio(page, "实战")).toHaveAttribute("aria-checked", "true");
  await expect(radio(page, "答疑")).toHaveAttribute("aria-checked", "false");

  await radio(page, "答疑").click();
  await page.reload();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
  await expect(radio(page, "答疑")).toHaveAttribute("aria-checked", "true");

  await ask(page, "这两个词一样吗", "意思不同。");
  await btn(page, "新对话").click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
  await expect(radio(page, "答疑")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("想弄懂什么，直接问我")).toBeVisible();
  await expect(page.locator(".messages")).toHaveCount(0);

  await radio(page, "实战").click();
  await page.reload();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
  await expect(radio(page, "实战")).toHaveAttribute("aria-checked", "true");

  await startChat(page);
  await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
  await btn(page, "新对话").click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
  await expect(page.locator(".chat-status")).toHaveCount(0);
  await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
});

test("M4 实战、答疑、对话三种状态的输入框占位文字", async ({ page }) => {
  await open(page);
  await expect(field(page)).toHaveAttribute("placeholder", "输入中文或韩语");
  await radio(page, "答疑").click();
  await expect(field(page)).toHaveAttribute("placeholder", "问词义、语法，或某句怎么说");
  await radio(page, "实战").click();
  await expect(field(page)).toHaveAttribute("placeholder", "输入中文或韩语");
  await startChat(page);
  await expect(field(page)).toHaveAttribute("placeholder", "用韩语回复");
});

test("M5 实战和答疑的空状态三行文案", async ({ page }) => {
  await open(page);
  for (const line of [
    "想说哪句，直接发给我",
    "发中文，直接给你韩语说法",
    "发韩语，帮你看对不对，还能接着聊",
  ]) {
    await expect(page.locator(".empty").getByText(line, { exact: true })).toBeVisible();
  }
  await radio(page, "答疑").click();
  for (const line of [
    "想弄懂什么，直接问我",
    "可以问词义区别、语法怎么用",
    "也可以问某句怎么说，我会连用法一起讲",
  ]) {
    await expect(page.locator(".empty").getByText(line, { exact: true })).toBeVisible();
  }
});

test("M6 实战且对话中切换条右侧显示韩语对话中和退出对话", async ({ page }) => {
  await open(page);
  await startChat(page);
  await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
  const status = page.locator(".chat-status");
  await expect(status.getByText("韩语对话中", { exact: true })).toBeVisible();
  await expect(status.getByRole("button", { name: "退出对话", exact: true })).toBeVisible();
  const switchBox = (await page.locator(".mode-switch").boundingBox())!;
  const statusBox = (await status.boundingBox())!;
  expect(statusBox.x).toBeGreaterThan(switchBox.x + switchBox.width);
});

test("M7 对话中切到答疑挂起对话、刷新保留、切回直接恢复及挂起时新对话", async ({ page }) => {
  await open(page);
  await startChat(page);

  await radio(page, "答疑").click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
  await expect(page.locator(".chat-status")).toHaveCount(0);
  const pausedPractice = radio(page, "实战，有进行中的韩语对话");
  await expect(pausedPractice).toBeVisible();
  await expect(pausedPractice).toHaveAttribute("aria-checked", "false");
  await expect(pausedPractice.locator(".chat-dot")).toBeVisible();

  await ask(page, "정신 和 신경 有什么区别", "平时用法差别很大。");
  expect((await messages(page)).at(-1)).toEqual(askMsg("정신 和 신경 有什么区别"));

  await page.reload();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
  await expect(pausedPractice).toBeVisible();
  await expect(pausedPractice.locator(".chat-dot")).toBeVisible();

  await pausedPractice.click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
  await expect(field(page)).toHaveAttribute("placeholder", "用韩语回复");
  await expect(page.locator(".chat-status")).toBeVisible();
  await expect(radio(page, "实战")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".chat-dot")).toHaveCount(0);

  await ask(page, "네, 잘 지내요.", "다행이네요!");
  expect((await messages(page)).at(-1)).toEqual(chat("네, 잘 지내요."));

  await radio(page, "答疑").click();
  await expect(pausedPractice.locator(".chat-dot")).toBeVisible();
  await btn(page, "新对话").click();
  await expect(page.locator(".messages")).toHaveCount(0);
  await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
  await expect(page.getByText("想弄懂什么，直接问我")).toBeVisible();
  await expect(page.locator(".chat-dot")).toHaveCount(0);
  await expect(radio(page, "实战")).toBeVisible();
  await radio(page, "实战").click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
  await expect(field(page)).toHaveAttribute("placeholder", "输入中文或韩语");
  await expect(page.locator(".chat-status")).toHaveCount(0);
});

test("M8 三种模式下最后一条 user 内容带对应标记且去掉首尾空白", async ({ page }) => {
  await open(page);
  await ask(page, "  \n你好\n　 ", "안녕하세요.");
  expect((await messages(page)).at(-1)).toEqual(practice("你好"));

  await radio(page, "答疑").click();
  await ask(page, " \n语法怎么用  ", "这样用。");
  expect((await messages(page)).at(-1)).toEqual(askMsg("语法怎么用"));

  await radio(page, "实战").click();
  await startChat(page);
  await ask(page, " \n네, 좋아요\t ", "좋네요!");
  expect((await messages(page)).at(-1)).toEqual(chat("네, 좋아요"));
});

test("X1 讲一下用法的显示条件和全部不显示情况", async ({ page }) => {
  await open(page);
  const explain = page.locator("button.explain");

  // 正在生成时不显示
  await send(page, "这个软件好好玩");
  await push(page, start, textStart(), delta("이 앱 너무 재밌어요."));
  await expect(explain).toHaveCount(0);
  await push(page, ...textEnd(), ...finish());
  await expect(explain).toHaveCount(1);
  await expect(explain).toHaveText("讲一下用法");

  // 下一轮正在生成时上一轮按钮消失
  await send(page, "两句问候");
  await expect(explain).toHaveCount(0);
  await reply(page, "안녕하세요.\n\n반갑습니다.");
  // 不是最新一轮的不显示，最新一轮多行纯韩文显示
  await expect(page.locator(".reply").first().locator("button.explain")).toHaveCount(0);
  await expect(lastReply(page).locator("button.explain")).toHaveCount(1);

  // 原文是纯韩文（点评）不显示
  await ask(page, "안녕하세요", "안녕하세요.");
  await expect(explain).toHaveCount(0);

  // 回复里有中文（追问的解释）不显示
  await ask(page, "两个什么意思", "두 개 就是“两个”。");
  await expect(explain).toHaveCount(0);
  await ask(page, "两个什么意思", "두 개\n意思是两个。");
  await expect(explain).toHaveCount(0);

  // 回复被停止不显示
  await send(page, "早安");
  await push(page, start, textStart(), delta("좋은 아침이에요."));
  await btn(page, "停止生成").click();
  await expect(lastReply(page)).toContainText("已停止");
  await expect(explain).toHaveCount(0);

  // 回复没写完（max_tokens）不显示
  await send(page, "早安");
  await reply(page, "좋은 아침이에요.", "max_tokens");
  await expect(lastReply(page)).toContainText("回复没写完");
  await expect(explain).toHaveCount(0);

  // 答疑里的回复（即使原文含汉字且回复纯韩文）不显示
  await radio(page, "答疑").click();
  await ask(page, "你好怎么说", "안녕하세요.");
  await expect(explain).toHaveCount(0);

  // 对话模式里发中文得到的纯韩文翻译不显示
  await radio(page, "实战").click();
  await startChat(page);
  await ask(page, "我想吃辣的", "매운 음식 먹고 싶어요.");
  await expect(explain).toHaveCount(0);
});

test("X3 点讲一下用法发隐藏答疑请求、多行以空格连接、状态不变、出错重试与刷新保留", async ({ page }) => {
  await open(page);
  await ask(page, "这个软件好好玩", "이 앱 너무 재밌어요.");
  const explain = btn(page, "讲一下用法");
  await expect(explain).toBeVisible();

  await explain.click();
  await expect(bubbles(page)).toHaveText(["这个软件好好玩"]);
  await expect(page.locator(".reply")).toHaveCount(2);
  await expect(explain).toHaveCount(0);
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
  await expect.poll(async () => (await calls(page)).length).toBe(2);
  expect((await messages(page)).at(-1)).toEqual(askMsg(explainPrefix + "이 앱 너무 재밌어요."));

  const explanation = "这句把 재미있어요 缩成了 재밌어요。";
  await reply(page, explanation);
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
  await expect(explain).toHaveCount(0);
  const stored = JSON.parse((await read(page, historyName))!);
  expect(stored.asking).toBe(false);
  expect(stored.chatting).toBe(false);
  expect(stored.turns.at(-1).question).toEqual({
    mode: "ask",
    text: explainPrefix + "이 앱 너무 재밌어요.",
    hidden: true,
  });

  await page.reload();
  await expect(bubbles(page)).toHaveText(["这个软件好好玩"]);
  await expect(page.locator(".reply")).toHaveCount(2);
  await expect(lastReply(page)).toContainText("这句把");
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");

  // 多行翻译用一个空格连成一行
  await ask(page, "两句打招呼", "안녕하세요.\n\n만나서 반가워요.");
  const beforeMulti = (await calls(page)).length;
  await btn(page, "讲一下用法").click();
  await expect.poll(async () => (await calls(page)).length).toBe(beforeMulti + 1);
  expect((await messages(page)).at(-1)).toEqual(askMsg(explainPrefix + "안녕하세요. 만나서 반가워요."));
  await reply(page, "两句都很常用。");

  // 失败后点再试一次重发同一条内容
  await ask(page, "谢谢", "고마워요.");
  const bubbleCount = await bubbles(page).count();
  await fail(page, 500);
  await btn(page, "讲一下用法").click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Claude 那边暂时出错了");
  expect(await bubbles(page).count()).toBe(bubbleCount);
  const failedMessages = await messages(page);
  expect(failedMessages.at(-1)).toEqual(askMsg(explainPrefix + "고마워요."));

  await fail(page);
  await alert.getByRole("button", { name: "再试一次" }).click();
  await reply(page, "고마워요 是敬语的谢谢。");
  expect(await messages(page)).toEqual(failedMessages);
  expect(await bubbles(page).count()).toBe(bubbleCount);
  await page.reload();
  await expect(lastReply(page)).toContainText("是敬语的谢谢");
});

test("X4 切到答疑后上一条实战翻译的讲一下用法仍然可用", async ({ page }) => {
  await open(page);
  await ask(page, "这个软件好好玩", "이 앱 너무 재밌어요.");
  await radio(page, "答疑").click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");

  const explain = btn(page, "讲一下用法");
  await expect(explain).toBeVisible();
  await explain.click();
  await expect.poll(async () => (await calls(page)).length).toBe(2);
  expect((await messages(page)).at(-1)).toEqual(askMsg(explainPrefix + "이 앱 너무 재밌어요."));
  await reply(page, "口语缩略用法。");
  await expect(bubbles(page)).toHaveText(["这个软件好好玩"]);
  await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
  await expect(explain).toHaveCount(0);
});

test("X5 接着用韩语聊显示条件及在答疑下点击直接回到实战并进入对话", async ({ page }) => {
  await open(page);
  const startBtn = btn(page, "接着用韩语聊");

  // 答疑模式发纯韩文不显示
  await radio(page, "答疑").click();
  await ask(page, "배고파요", "意思：我饿了。");
  await expect(startBtn).toHaveCount(0);

  // 实战模式停止或未写完不显示
  await radio(page, "实战").click();
  await send(page, "배고파요");
  await push(page, start, textStart(), delta("说得对。"));
  await btn(page, "停止生成").click();
  await expect(startBtn).toHaveCount(0);

  await send(page, "배고파요");
  await reply(page, "说得对。", "max_tokens");
  await expect(startBtn).toHaveCount(0);

  // 实战完成纯韩文后切到答疑，点击仍切回实战并进入对话
  await ask(page, "배고파요", "说得对。\n배고파요.");
  await expect(startBtn).toBeVisible();
  await radio(page, "答疑").click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
  await expect(startBtn).toBeVisible();

  const beforeChat = (await calls(page)).length;
  await startBtn.click();
  await expect(radio(page, "实战")).toHaveAttribute("aria-checked", "true");
  await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
  await expect(page.locator(".chat-status")).toBeVisible();
  await expect.poll(async () => (await calls(page)).length).toBe(beforeChat + 1);
  expect((await messages(page)).at(-1)).toEqual(chat(opened));
  await expect(page.getByText(opened)).toHaveCount(0);
  await reply(page, "뭐 먹고 싶어요?");
  await expect(startBtn).toHaveCount(0);
});

test("L1 主句与例句判定覆盖对话、点评、翻译、答疑与讲解全部场景", async ({ page }) => {
  await open(page);
  const blocks = () => lastReply(page).locator('button[data-kind="block"]');
  const examples = () => lastReply(page).locator('button[data-kind="example"]');

  // L1c-1: 实战翻译（一行韩文 → block）
  await ask(page, "这个软件好好玩", "이 앱 너무 재밌어요.");
  await expect(blocks()).toHaveText(["이 앱 너무 재밌어요."]);
  await expect(examples()).toHaveCount(0);

  // L1c-5: 点「讲一下用法」得到的讲解里的例句（example）
  await btn(page, "讲一下用法").click();
  await reply(page, [
    "这句把 재미있어요 缩成了 재밌어요。",
    "",
    "类似的句子：",
    "이 게임도 재밌어요.",
    "这个游戏也很好玩。",
  ].join("\n"));
  await expect(blocks()).toHaveCount(0);
  await expect(examples()).toHaveText(["이 게임도 재밌어요."]);

  // L1c-4: 实战追问的解释末尾带一句例句（example）
  await ask(page, "还有别的例子吗", [
    "可以用在夸电影或游戏上。",
    "이 영화 진짜 재밌어요.",
  ].join("\n"));
  await expect(blocks()).toHaveCount(0);
  await expect(examples()).toHaveText(["이 영화 진짜 재밌어요."]);

  // L1c-2: 答疑里「某句怎么说」（首行韩文 block，后面的别的说法 example）
  await radio(page, "答疑").click();
  await ask(page, "这个软件好好玩 怎么说", [
    "이 앱 너무 재밌어요.",
    "",
    "재밌어요 是 재미있어요 的口语缩略，语气轻松。",
    "",
    "对朋友可以说：",
    "이 앱 진짜 재밌어.",
  ].join("\n"));
  await expect(blocks()).toHaveText(["이 앱 너무 재밌어요."]);
  await expect(examples()).toHaveText(["이 앱 진짜 재밌어."]);

  // L1c-3: 答疑比较两个词（首行是中文结论 → 没有 block，两句例句都是 example）
  await ask(page, "정신和신경是类似的意思吗", [
    "정신 偏“神智、精力”，신경 偏“神经、在意”，平时用法差别很大。",
    "",
    "요즘 너무 바빠서 정신이 없어요.",
    "最近太忙了，忙得晕头转向。",
    "",
    "그런 말은 신경 쓰지 마세요.",
    "那种话别放在心上。",
  ].join("\n"));
  await expect(blocks()).toHaveCount(0);
  await expect(examples()).toHaveText([
    "요즘 너무 바빠서 정신이 없어요.",
    "그런 말은 신경 쓰지 마세요.",
  ]);

  // L1b: 实战模式下使用者发纯韩文（点评），第一个独占韩文行是 block，之后是 example
  await radio(page, "实战").click();
  await ask(page, "배고파요. 삶은 계란 두 먹고 싶어요.", [
    "要改一下：",
    "배고파요. 삶은 계란 두 개 먹고 싶어요.",
    "意思：我饿了，想吃两个水煮蛋。",
    "也可以说：",
    "배가 너무 고파요.",
  ].join("\n"));
  await expect(blocks()).toHaveText(["배고파요. 삶은 계란 두 개 먹고 싶어요."]);
  await expect(examples()).toHaveText(["배가 너무 고파요."]);

  // L1a: 对话模式隐藏开场消息 + 纯韩文带「更自然的说法：」下单独一行改正句和接话句，全部是 block
  await btn(page, "接着用韩语聊").click();
  await reply(page, "삶은 계란 두 개면 든든하겠네요!\n오늘 점심에는 뭐 먹을 거예요?\n<zh>两个水煮蛋挺顶饱！中午吃什么？</zh>");
  await expect(blocks()).toHaveText([
    "삶은 계란 두 개면 든든하겠네요!",
    "오늘 점심에는 뭐 먹을 거예요?",
  ]);
  await expect(examples()).toHaveCount(0);

  await ask(page, "김치찌개 먹어 싶어요", [
    "更自然的说法：",
    "김치찌개 먹고 싶어요.",
    "김치찌개 맛있죠! 매운 음식 잘 먹어요?",
    "<zh>泡菜汤很好吃吧！你能吃辣吗？</zh>",
  ].join("\n"));
  await expect(blocks()).toHaveText([
    "김치찌개 먹고 싶어요.",
    "김치찌개 맛있죠! 매운 음식 잘 먹어요?",
  ]);
  await expect(examples()).toHaveCount(0);
});

test("A 实战含韩文混合提问时，恰好一行独占韩文为主句、两行独占韩文均为例句且无讲一下用法", async ({ page }) => {
  await open(page);
  const blocks = () => lastReply(page).locator('button[data-kind="block"]');
  const examples = () => lastReply(page).locator('button[data-kind="example"]');

  await ask(page, "오늘 날씨가 좋아 这句对吗", [
    "要改一下：",
    "오늘 날씨가 좋아요.",
    "意思：今天天气很好。",
    "加上句尾敬语，听起来更礼貌。",
  ].join("\n"));
  await expect(blocks()).toHaveText(["오늘 날씨가 좋아요."]);
  await expect(examples()).toHaveCount(0);
  await expect(lastReply(page).locator("button.explain")).toHaveCount(0);

  await ask(page, "오늘 날씨가 좋아 这句对吗", [
    "要改一下：",
    "오늘 날씨가 좋아요.",
    "意思：今天天气很好。",
    "也可以说：",
    "오늘 날씨가 정말 좋아요.",
  ].join("\n"));
  await expect(blocks()).toHaveCount(0);
  await expect(examples()).toHaveText(["오늘 날씨가 좋아요.", "오늘 날씨가 정말 좋아요."]);
  await expect(lastReply(page).locator("button.explain")).toHaveCount(0);
});

test("N4 实战模式主句与例句判定（空行点评、无空行点评、多句别的说法、单句例句与纯韩文点评）及字号比较", async ({ page }) => {
  await open(page);
  const blocks = () => lastReply(page).locator('button[data-kind="block"]');
  const examples = () => lastReply(page).locator('button[data-kind="example"]');
  const inlines = () => lastReply(page).locator('button[data-kind="inline"]');
  const fontSize = (locator: ReturnType<typeof blocks>) =>
    locator.evaluateAll(nodes => nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));

  // a. 混合提问，回复带空行、恰好一行独占韩文 -> block
  await ask(page, "오늘 날씨가 좋아 这句对吗", [
    "说得对。",
    "",
    "오늘 날씨가 좋아.",
    "",
    "意思：今天天气很好。（这是半语，对朋友说用）",
  ].join("\n"));
  await expect(blocks()).toHaveText(["오늘 날씨가 좋아."]);
  await expect(examples()).toHaveCount(0);
  const [blockSizeA] = await fontSize(blocks());

  // b. 同一提问，三行之间没有空行 -> block
  await ask(page, "오늘 날씨가 좋아 这句对吗", [
    "说得对。",
    "오늘 날씨가 좋아.",
    "意思：今天天气很好。（这是半语，对朋友说用）",
  ].join("\n"));
  await expect(blocks()).toHaveText(["오늘 날씨가 좋아."]);
  await expect(examples()).toHaveCount(0);
  const [blockSizeB] = await fontSize(blocks());

  // c. 混合提问「还有别的说法吗」，三行独占韩文 -> 全是 example，字号相同，无 block，无讲一下用法
  await ask(page, "밥 먹었어요 还有别的说法吗", [
    "常用的还有这几个：",
    "",
    "식사하셨어요?",
    "对长辈、上司或客人说，更礼貌。",
    "",
    "밥 먹었어?",
    "对朋友、晚辈说，是半语。",
    "",
    "점심 드셨어요?",
    "直接问具体哪一顿，礼貌说法，드시다 是 먹다 的敬语。",
  ].join("\n"));
  await expect(blocks()).toHaveCount(0);
  await expect(examples()).toHaveText(["식사하셨어요?", "밥 먹었어?", "점심 드셨어요?"]);
  await expect(inlines()).toHaveText(["드시다", "먹다"]);
  await expect(lastReply(page).locator("button.explain")).toHaveCount(0);
  const exampleSizesC = await fontSize(examples());
  expect(exampleSizesC).toHaveLength(3);
  expect(new Set(exampleSizesC).size).toBe(1);

  // d. 混合提问「举个例子」，含行内韩文解释 + 恰好一行独占韩文 -> block
  await ask(page, "갓생 是什么意思，举个例子", [
    "갓생 是 갓（God）和 인생（人生）合起来的新词，指自律、充实的生活。",
    "",
    "올해는 꼭 갓생 살 거예요.",
    "今年我一定要过上自律的生活。",
  ].join("\n"));
  await expect(blocks()).toHaveText(["올해는 꼭 갓생 살 거예요."]);
  await expect(examples()).toHaveCount(0);
  await expect(inlines()).toHaveText(["갓생", "갓", "인생"]);
  const [blockSizeD] = await fontSize(blocks());

  // e. 纯韩文提问，两行独占韩文 -> 第一句 block，第二句 example
  await ask(page, "배고파요. 삶은 계란 두 먹고 싶어요.", [
    "要改一下：",
    "배고파요. 삶은 계란 두 개 먹고 싶어요.",
    "意思：我饿了，想吃两个水煮蛋。",
    "也可以说：",
    "배가 고파서 삶은 계란 두 개 먹고 싶어요.",
  ].join("\n"));
  await expect(blocks()).toHaveText(["배고파요. 삶은 계란 두 개 먹고 싶어요."]);
  await expect(examples()).toHaveText(["배가 고파서 삶은 계란 두 개 먹고 싶어요."]);
  const [blockSizeE] = await fontSize(blocks());
  const [exampleSizeE] = await fontSize(examples());

  for (const b of [blockSizeA!, blockSizeB!, blockSizeD!, blockSizeE!]) {
    for (const e of [...exampleSizesC, exampleSizeE!]) {
      expect(b).toBeGreaterThan(e);
    }
  }
});

test("B 实战多行纯韩文翻译全部为主句，点讲一下用法以空格连接（含空行与无空行）", async ({ page }) => {
  await open(page);
  for (const answer of ["오늘은 추워요.\n내일 봐요.", "오늘은 추워요.\n\n내일 봐요."]) {
    await ask(page, "今天很冷。明天见。", answer);
    await expect(lastReply(page).locator('button[data-kind="block"]')).toHaveText([
      "오늘은 추워요.",
      "내일 봐요.",
    ]);
    await expect(lastReply(page).locator('button[data-kind="example"]')).toHaveCount(0);
    const explain = lastReply(page).locator("button.explain");
    await expect(explain).toBeVisible();
    await expect(explain).toHaveText("讲一下用法");

    const before = (await calls(page)).length;
    await explain.click();
    await expect.poll(async () => (await calls(page)).length).toBe(before + 1);
    expect((await messages(page)).at(-1)).toEqual(askMsg(explainPrefix + "오늘은 추워요. 내일 봐요."));
    await reply(page, "两句都是常用的口语表达。");
  }
});

test("C 切换条按住修饰键的方向键不处理且不阻止默认行为，无修饰键四向均可切换", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    type KeyRecord = {
      key: string; alt: boolean; ctrl: boolean; meta: boolean; shift: boolean; prevented: boolean;
    };
    const log: KeyRecord[] = [];
    (window as unknown as { __keyLog: KeyRecord[] }).__keyLog = log;
    window.addEventListener("keydown", event => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
        log.push({
          key: event.key,
          alt: event.altKey,
          ctrl: event.ctrlKey,
          meta: event.metaKey,
          shift: event.shiftKey,
          prevented: event.defaultPrevented,
        });
      }
    });
  });

  const practiceRadio = radio(page, "实战");
  const askRadio = radio(page, "答疑");
  const lastLog = () => page.evaluate(() =>
    (window as unknown as {
      __keyLog: { key: string; alt: boolean; ctrl: boolean; meta: boolean; shift: boolean; prevented: boolean }[];
    }).__keyLog.at(-1)!,
  );
  const logCount = () => page.evaluate(() =>
    (window as unknown as { __keyLog: unknown[] }).__keyLog.length,
  );

  await practiceRadio.focus();
  await expect(practiceRadio).toBeFocused();

  const modifiers = [
    ["Alt", "alt"],
    ["Control", "ctrl"],
    ["Meta", "meta"],
    ["Shift", "shift"],
  ] as const;
  for (const [mod, prop] of modifiers) {
    for (const arrow of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"] as const) {
      const before = await logCount();
      await page.keyboard.press(`${mod}+${arrow}`);
      expect(await logCount(), `${mod}+${arrow} 未触发 keydown`).toBe(before + 1);
      const record = await lastLog();
      expect(record.key).toBe(arrow);
      expect(record[prop]).toBe(true);
      expect(record.prevented, `${mod}+${arrow} 不应阻止默认行为`).toBe(false);
      await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
      await expect(practiceRadio).toHaveAttribute("aria-checked", "true");
      await expect(practiceRadio).toBeFocused();
    }
  }

  for (const [arrow, expectedMode, target] of [
    ["ArrowRight", "ask", askRadio],
    ["ArrowLeft", "practice", practiceRadio],
    ["ArrowDown", "ask", askRadio],
    ["ArrowUp", "practice", practiceRadio],
  ] as const) {
    const before = await logCount();
    await page.keyboard.press(arrow);
    expect(await logCount()).toBe(before + 1);
    const record = await lastLog();
    expect(record.key).toBe(arrow);
    expect(record.prevented, `${arrow} 应阻止默认行为`).toBe(true);
    await expect(modeBar(page)).toHaveAttribute("data-mode", expectedMode);
    await expect(target).toHaveAttribute("aria-checked", "true");
    await expect(target).toBeFocused();
  }
});

for (const switchToAsk of [false, true]) {
  test("D 对话开场失败退出" + (switchToAsk ? "并切到答疑" : "") + "后点再试一次，回到对话中且不多出卡片", async ({ page }) => {
    await open(page);
    await ask(page, "안녕", "说得对。\n안녕");
    await fail(page, 500);
    await btn(page, "接着用韩语聊").click();

    const alert = page.getByRole("alert");
    await expect(alert).toContainText("Claude 那边暂时出错了");
    await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
    const cards = page.locator(".messages > .reply, .messages > .error");
    await expect(cards).toHaveCount(2);

    await btn(page, "退出对话").click();
    await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
    if (switchToAsk) {
      await radio(page, "答疑").click();
      await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
    }

    await fail(page);
    await alert.getByRole("button", { name: "再试一次" }).click();
    await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
    await reply(page, "잘 지내요?");

    await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
    await expect(page.locator(".chat-status")).toBeVisible();
    await expect(cards).toHaveCount(2);
    await expect(page.locator(".reply")).toHaveCount(2);
    await expect(page.locator(".error")).toHaveCount(0);
    await expect(bubbles(page)).toHaveText(["안녕"]);
    expect((await messages(page)).at(-1)).toEqual(chat(opened));
    const stored = JSON.parse((await read(page, historyName))!);
    expect(stored.asking).toBe(false);
    expect(stored.chatting).toBe(true);
    expect(stored.turns).toHaveLength(2);
  });
}

test("T2 答疑模式比较项标题渲染为行内按钮可朗读，并校验首行标题与实战、空行、单行及无内容标签反例", async ({ page }) => {
  await open(page);
  await radio(page, "答疑").click();

  const compareReply = [
    "먹고 있어요 强调“此刻正在吃”，먹어요 是一般的“吃”。",
    "",
    "먹고 있어요",
    "意思：正在吃。",
    "什么时候用：强调此刻。",
    "",
    "먹어요",
    "意思：吃。",
    "什么时候用：说习惯。",
    "",
    "지금 밥 먹고 있어요.",
    "我现在正在吃饭。",
  ].join("\n");

  // 正例：答疑模式里两个被比较项为 .reply-text.heading + data-kind="inline"，最后一句是 example
  await ask(page, "먹고 있어요 和 먹어요 有什么区别", compareReply);
  const reply1 = lastReply(page);
  const headings = reply1.locator(".reply-text.heading");
  const headingButtons = reply1.locator('.reply-text.heading > button[data-kind="inline"]');
  await expect(headings).toHaveCount(2);
  await expect(headingButtons).toHaveText(["먹고 있어요", "먹어요"]);
  await expect(reply1.locator('button[data-kind="block"]')).toHaveCount(0);
  await expect(reply1.locator('button[data-kind="example"]')).toHaveText(["지금 밥 먹고 있어요."]);

  for (const [i, text] of ["먹고 있어요", "먹어요"].entries()) {
    const button = headingButtons.nth(i);
    await expect(button).toHaveAttribute("lang", "ko");
    await expect(button).toHaveAttribute("data-kind", "inline");
    await expect(button).toHaveAttribute("aria-label", "朗读：" + text);
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(button).toHaveCSS("font-size", "16px");
    await button.click();
    await speechEvent(page, "start");
    expect((await speechLog(page)).calls.at(-1)).toBe(text);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await speechEvent(page, "end");
    await expect(button).toHaveAttribute("aria-pressed", "false");
  }

  // 反例 1：同一段回复在实战模式下发，没有 .heading
  await radio(page, "实战").click();
  await ask(page, "먹고 있어요 和 먹어요 有什么区别", compareReply);
  const reply2 = lastReply(page);
  await expect(reply2.locator(".heading")).toHaveCount(0);
  await expect(reply2.locator('button[data-kind="block"]')).toHaveCount(0);
  await expect(reply2.locator('button[data-kind="example"]')).toHaveText([
    "먹고 있어요",
    "먹어요",
    "지금 밥 먹고 있어요.",
  ]);

  // 反例 2：答疑里韩文行和紧接的两行标签之间有空行 → 仍是 example
  await radio(page, "答疑").click();
  await ask(page, "먹고 있어요 怎么用", [
    "表示正在进行。",
    "",
    "먹고 있어요",
    "",
    "意思：正在吃。",
    "什么时候用：强调此刻。",
  ].join("\n"));
  const reply3 = lastReply(page);
  await expect(reply3.locator(".heading")).toHaveCount(0);
  await expect(reply3.locator('button[data-kind="example"]')).toHaveText(["먹고 있어요"]);

  // 反例 3：第一行标签只有标签没有内容（即使第二行是完整标签）→ 仍是 example
  await ask(page, "这个怎么拆", [
    "下面看关键语法。",
    "",
    "먹고 있어요",
    "关键语法：",
    "意思：正在吃。",
  ].join("\n"));
  const reply4 = lastReply(page);
  await expect(reply4.locator(".heading")).toHaveCount(0);
  await expect(reply4.locator('button[data-kind="example"]')).toHaveText(["먹고 있어요"]);

  // 正例 2：答疑回复第一行就是韩文、紧接两行有效标签 → 第一行按标题显示
  await ask(page, "正在吃怎么说", [
    "먹고 있어요.",
    "意思：正在吃。",
    "什么时候用：强调此刻。",
  ].join("\n"));
  const reply5 = lastReply(page);
  await expect(reply5.locator(".reply-text.heading")).toHaveCount(1);
  await expect(reply5.locator('.reply-text.heading > button[data-kind="inline"]')).toHaveText(["먹고 있어요."]);
  await expect(reply5.locator('button[data-kind="block"]')).toHaveCount(0);
  await expect(reply5.locator('button[data-kind="example"]')).toHaveCount(0);

  // 反例 4：第一行韩文后只跟一行标签 → 第一行仍是主句 block
  await ask(page, "正在吃意思是什么", [
    "먹고 있어요.",
    "意思：正在吃。",
    "口语里很常用。",
  ].join("\n"));
  const reply6 = lastReply(page);
  await expect(reply6.locator(".heading")).toHaveCount(0);
  await expect(reply6.locator('button[data-kind="block"]')).toHaveText(["먹고 있어요."]);
  await expect(reply6.locator('button[data-kind="example"]')).toHaveCount(0);

  // 反例 5：第一行韩文后是空行 → 第一行仍是主句 block
  await ask(page, "正在吃怎么说和怎么用", [
    "먹고 있어요.",
    "",
    "意思：正在吃。",
    "什么时候用：强调此刻。",
  ].join("\n"));
  const reply7 = lastReply(page);
  await expect(reply7.locator(".heading")).toHaveCount(0);
  await expect(reply7.locator('button[data-kind="block"]')).toHaveText(["먹고 있어요."]);
  await expect(reply7.locator('button[data-kind="example"]')).toHaveCount(0);
});

for (const [label, device] of [["390", mobile], ["1280", desktop]] as const) {
  test.describe("U4 答疑标题判定 " + label, () => {
    test.use(device);

    test("U4 紧接两行有效标签才成标题，单行标签、夹空行、第二行无内容与实战模式均不出标题", async ({ page }) => {
      await open(page);
      await radio(page, "答疑").click();

      const validHeadingReply = [
        "先看这一组表达：",
        "",
        "먹고 있어요",
        "意思：正在吃。",
        "什么时候用：强调此刻。",
      ].join("\n");

      // 1. 答疑里紧接两行有效标签 -> 标题
      await ask(page, "먹고 있어요 怎么用", validHeadingReply);
      const r1 = lastReply(page);
      await expect(r1.locator(".reply-text.heading")).toHaveCount(1);
      await expect(r1.locator('.reply-text.heading > button[data-kind="inline"]')).toHaveText(["먹고 있어요"]);
      await expect(r1.locator('button[data-kind="block"]')).toHaveCount(0);
      await expect(r1.locator('button[data-kind="example"]')).toHaveCount(0);

      // 2. 只跟着一行标签加空行 -> 例句
      await ask(page, "给一个吃饭例句", [
        "下面看一个例句：",
        "",
        "지금 밥 먹고 있어요.",
        "意思：我现在正在吃饭。",
        "",
        "日常口语里很常用。",
      ].join("\n"));
      const r2 = lastReply(page);
      await expect(r2.locator(".heading")).toHaveCount(0);
      await expect(r2.locator('button[data-kind="block"]')).toHaveCount(0);
      await expect(r2.locator('button[data-kind="example"]')).toHaveText(["지금 밥 먹고 있어요."]);

      // 3. 两行标签之间夹空行 -> 例句
      await ask(page, "夹空行的写法", [
        "说明如下：",
        "",
        "먹고 있어요",
        "意思：正在吃。",
        "",
        "什么时候用：强调此刻。",
      ].join("\n"));
      const r3 = lastReply(page);
      await expect(r3.locator(".heading")).toHaveCount(0);
      await expect(r3.locator('button[data-kind="block"]')).toHaveCount(0);
      await expect(r3.locator('button[data-kind="example"]')).toHaveText(["먹고 있어요"]);

      // 4. 第二行只有标签没有内容 -> 例句
      await ask(page, "第二行标签无内容", [
        "说明如下：",
        "",
        "먹고 있어요",
        "意思：正在吃。",
        "什么时候用：",
      ].join("\n"));
      const r4 = lastReply(page);
      await expect(r4.locator(".heading")).toHaveCount(0);
      await expect(r4.locator('button[data-kind="block"]')).toHaveCount(0);
      await expect(r4.locator('button[data-kind="example"]')).toHaveText(["먹고 있어요"]);

      // 5. 实战模式相同结构不出标题 -> 例句
      await radio(page, "实战").click();
      await ask(page, "这两个表达有什么区别", validHeadingReply);
      const r5 = lastReply(page);
      await expect(r5.locator(".heading")).toHaveCount(0);
      await expect(r5.locator('button[data-kind="block"]')).toHaveCount(0);
      await expect(r5.locator('button[data-kind="example"]')).toHaveText(["먹고 있어요"]);
    });
  });
}

for (const [label, device] of [["390", mobile], ["1280", desktop]] as const) {
  test.describe("V5 首行标题 " + label, () => {
    test.use(device);

    test("V5 答疑首行紧接两行标签为标题且两项同字号同高可朗读，空行、单行标签与实战首行均为主句", async ({ page }) => {
      await open(page);
      await radio(page, "答疑").click();

      const firstLineCompare = [
        "먹고 있어요",
        "意思：正在吃。",
        "什么时候用：强调此刻。",
        "",
        "먹어요",
        "意思：吃。",
        "什么时候用：说习惯。",
      ].join("\n");

      // 1. 答疑首行比较回复 -> 两项都在 .reply-text.heading 里，字号和按钮高度相同，均可点击朗读
      await ask(page, "먹고 있어요 和 먹어요 有什么区别", firstLineCompare);
      const r1 = lastReply(page);
      const headings = r1.locator(".reply-text.heading");
      const headingButtons = r1.locator('.reply-text.heading > button[data-kind="inline"]');
      await expect(headings).toHaveCount(2);
      await expect(headingButtons).toHaveText(["먹고 있어요", "먹어요"]);
      await expect(r1.locator('button[data-kind="block"]')).toHaveCount(0);
      await expect(r1.locator('button[data-kind="example"]')).toHaveCount(0);

      const metrics = await headingButtons.evaluateAll(nodes =>
        nodes.map(node => ({
          fontSize: parseFloat(getComputedStyle(node).fontSize),
          height: node.getBoundingClientRect().height,
        })),
      );
      expect(metrics).toHaveLength(2);
      expect(metrics[0]!.fontSize).toBe(metrics[1]!.fontSize);
      expect(metrics[0]!.fontSize).toBe(16);
      expect(Math.abs(metrics[0]!.height - metrics[1]!.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(metrics[0]!.height - 30)).toBeLessThanOrEqual(1);

      for (const [i, text] of ["먹고 있어요", "먹어요"].entries()) {
        const button = headingButtons.nth(i);
        await button.click();
        await speechEvent(page, "start");
        expect((await speechLog(page)).calls.at(-1)).toBe(text);
        await expect(button).toHaveAttribute("aria-pressed", "true");
        await speechEvent(page, "end");
        await expect(button).toHaveAttribute("aria-pressed", "false");
      }

      // 2. 答疑首行韩文 + 空行 + 一段讲解 -> 第一行是主句 block
      await ask(page, "这个软件真好玩 怎么说", [
        "이 앱 진짜 재밌어요.",
        "",
        "진짜 表示“真的”，口语里常用来加强语气，재밌어요 是 재미있어요 的口语缩略。",
      ].join("\n"));
      const r2 = lastReply(page);
      await expect(r2.locator(".heading")).toHaveCount(0);
      await expect(r2.locator('button[data-kind="block"]')).toHaveText(["이 앱 진짜 재밌어요."]);
      await expect(r2.locator('button[data-kind="example"]')).toHaveCount(0);

      // 3. 答疑第一行韩文 + 第二行「意思：……」 + 第三行普通文字 -> 第一行是主句 block
      await ask(page, "这个软件真好玩 意思和用法", [
        "이 앱 진짜 재밌어요.",
        "意思：这个软件真的很好玩。",
        "口语里经常这样夸喜欢的软件或游戏。",
      ].join("\n"));
      const r3 = lastReply(page);
      await expect(r3.locator(".heading")).toHaveCount(0);
      await expect(r3.locator('button[data-kind="block"]')).toHaveText(["이 앱 진짜 재밌어요."]);
      await expect(r3.locator('button[data-kind="example"]')).toHaveCount(0);

      // 4. 同样的首行比较回复在实战模式下 -> 第一行是主句 block，不出标题
      await radio(page, "实战").click();
      await ask(page, "먹고 있어요 和 먹어요 有什么区别", firstLineCompare);
      const r4 = lastReply(page);
      await expect(r4.locator(".heading")).toHaveCount(0);
      await expect(r4.locator('button[data-kind="block"]')).toHaveText(["먹고 있어요"]);
      await expect(r4.locator('button[data-kind="example"]')).toHaveText(["먹어요"]);
    });
  });
}
