import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  answerSearch, ask, btn, bubbles, desktop, fail, field, lastReply, mobile, modeBar, open, push,
  radio, search, send, speechEvent, speechLog,
} from "./app";
import { delta, finish, start, textEnd, textStart } from "./stream";

const dailyLunchReply = [
  "오늘 점심 뭐 먹어요?",
  "",
  "这句用的是 해요 体，问句和陈述句的形式一样，说的时候句尾语调往上扬就是在提问。뭐 是 무엇 的口语缩略，日常说话基本都用 뭐。韩语口语里常把宾格助词 를 省掉，所以说 뭐 먹어요，不说 뭐를 먹어요。",
  "",
  "오늘：今天",
  "점심：午饭（也指中午）",
  "뭐：什么（무엇 的口语形式）",
  "먹다：吃",
  "",
  "对朋友可以说半语：",
  "오늘 점심 뭐 먹어?",
  "",
  "想问得更客气一点（比如问长辈或上司）可以用敬语：",
  "오늘 점심 뭐 드세요?",
].join("\n");

const longExplainReply = [
  "这句把 재미있어요 缩成了口语里更常用的 재밌어요，语气轻松自然。",
  "",
  "앱：应用、软件（来自英文 app，日常几乎都说这个）。",
  "너무：非常、好……（原意是“太”，口语里夸东西很常用）。",
  "재밌어요：好玩、有趣，原形是 재미있다。",
  "",
  ...Array.from({ length: 24 }, (_, i) => `用法补充第 ${i + 1} 条：口语里形容手机软件、游戏或视频有意思，都可以直接说 재밌어요。`),
].join("\n");

const longParagraphs = (prefix: string, count = 36) =>
  Array.from({ length: count }, (_, i) => `${prefix}第 ${i + 1} 行说明文字，用来确保回复内容明显超过一屏可视高度。`).join("\n");

async function streamReply(page: Page, text: string, chunks = 4) {
  const step = Math.max(1, Math.ceil(text.length / chunks));
  const parts: string[] = [];
  for (let i = 0; i < text.length; i += step) parts.push(text.slice(i, i + step));
  await push(page, start, textStart(), delta(parts[0]!));
  for (const part of parts.slice(1)) await push(page, delta(part));
  await push(page, ...textEnd(), ...finish());
  await expect(btn(page, "发送")).toBeVisible();
}

async function streamAsk(page: Page, question: string, answer: string, chunks = 4) {
  await send(page, question);
  await streamReply(page, answer, chunks);
}

function scrollMetrics(page: Page) {
  return page.getByRole("main").evaluate(el => {
    const rect = el.getBoundingClientRect();
    const maxScroll = el.scrollHeight - el.clientHeight;
    return {
      scrollTop: el.scrollTop,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      maxScroll,
      gap: maxScroll - el.scrollTop,
      mainTop: rect.top,
      mainBottom: rect.bottom,
      mainHeight: rect.height,
    };
  });
}

function offsetFromMainTop(page: Page, locator: Locator) {
  return locator.evaluate(el => {
    const main = document.querySelector("main")!;
    return el.getBoundingClientRect().top - main.getBoundingClientRect().top;
  });
}

async function expectAtBottom(page: Page) {
  await expect.poll(async () => {
    const m = await scrollMetrics(page);
    return Math.abs(m.scrollTop - m.maxScroll);
  }).toBeLessThanOrEqual(2);
}

async function expectOffsetNear(page: Page, locator: Locator, expected: number) {
  await expect.poll(async () => Math.abs((await offsetFromMainTop(page, locator)) - expected)).toBeLessThanOrEqual(2);
}

async function expectFullyVisibleInMain(page: Page, locator: Locator) {
  const result = await locator.evaluate(el => {
    const main = document.querySelector("main")!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, mainTop: main.top, mainBottom: main.bottom };
  });
  expect(result.top).toBeGreaterThanOrEqual(result.mainTop - 1);
  expect(result.bottom).toBeLessThanOrEqual(result.mainBottom + 1);
}

async function wheelMain(page: Page, deltaY: number) {
  const box = (await page.getByRole("main").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, deltaY);
}

for (const [label, device] of [["390", mobile], ["1280", desktop]] as const) {
  test.describe("T1 对话区自动定位 " + label, () => {
    test.use(device);

    test("T1a 短回复（实战一句翻译）贴底", async ({ page }) => {
      await open(page);
      await streamAsk(page, "你好", "안녕하세요.", 3);
      await expectAtBottom(page);

      // 积累超出视口高度的历史后，再发短翻译依然贴底
      await streamAsk(page, "先讲一段长内容", longParagraphs("历史说明", 30), 4);
      await streamAsk(page, "早上好", "좋은 아침이에요.", 3);
      const m = await scrollMetrics(page);
      expect(m.maxScroll).toBeGreaterThan(0);
      expect(Math.abs(m.scrollTop - m.maxScroll)).toBeLessThanOrEqual(2);
    });

    test("T1b 答疑长回复气泡距顶 16、主句完整可见，含前置历史同样成立", async ({ page }) => {
      await open(page);
      await radio(page, "答疑").click();

      await streamAsk(page, "你今天中午吃什么？", dailyLunchReply, 5);
      await expectOffsetNear(page, bubbles(page).last(), 16);
      const firstMain = lastReply(page).locator('button[data-kind="block"]');
      await expect(firstMain).toHaveText("오늘 점심 뭐 먹어요?");
      await expectFullyVisibleInMain(page, firstMain);

      // 前面已有几轮历史时同样成立
      await streamAsk(page, "你好怎么说", "안녕하세요.\n最常用的敬语问候。", 3);
      await streamAsk(page, "谢谢怎么说", "고마워요.\n日常礼貌说法。", 3);
      await streamAsk(page, "晚安怎么说", "잘 자요.\n睡前常用的礼貌道别。", 3);

      await streamAsk(page, "你今天中午吃什么？", dailyLunchReply, 5);
      const m = await scrollMetrics(page);
      expect(m.scrollTop).toBeGreaterThan(0);
      await expectOffsetNear(page, bubbles(page).last(), 16);
      const secondMain = lastReply(page).locator('button[data-kind="block"]');
      await expect(secondMain).toHaveText("오늘 점심 뭐 먹어요?");
      await expectFullyVisibleInMain(page, secondMain);
    });

    test("T1c 很长的流式回复气泡到顶后滚动位置不变而最大滚动值增大", async ({ page }) => {
      await open(page);
      await streamAsk(page, "第一轮", "안녕하세요.\n先留一点前置历史。", 3);
      await streamAsk(page, "第二轮", "감사합니다.\n让后面气泡需要滚动。", 3);

      await send(page, "请详细讲一下敬语");
      await push(page, start, textStart(), delta(longParagraphs("第一段", 30) + "\n"));
      await expectOffsetNear(page, bubbles(page).last(), 16);
      const first = await scrollMetrics(page);
      expect(first.scrollTop).toBeGreaterThan(0);
      expect(first.gap).toBeGreaterThan(50);

      await push(page, delta(longParagraphs("第二段", 30) + "\n"));
      await expect.poll(async () => (await scrollMetrics(page)).maxScroll).toBeGreaterThan(first.maxScroll + 300);
      const second = await scrollMetrics(page);
      expect(Math.abs(second.scrollTop - first.scrollTop)).toBeLessThanOrEqual(1);
      await expectOffsetNear(page, bubbles(page).last(), 16);

      await push(page, delta(longParagraphs("第三段", 30)), ...textEnd(), ...finish());
      await expect(btn(page, "发送")).toBeVisible();
      const third = await scrollMetrics(page);
      expect(third.maxScroll).toBeGreaterThan(second.maxScroll + 300);
      expect(Math.abs(third.scrollTop - first.scrollTop)).toBeLessThanOrEqual(1);
      await expectOffsetNear(page, bubbles(page).last(), 16);
    });

    test("T1d 生成中滚轮往下滚后不被拉回，再发新消息新气泡距顶 16", async ({ page }) => {
      await open(page);
      await send(page, "第一条长问题");
      await push(page, start, textStart(), delta(longParagraphs("起始段", 40) + "\n"));
      await expectOffsetNear(page, bubbles(page).last(), 16);
      const beforeWheel = await scrollMetrics(page);
      expect(beforeWheel.gap).toBeGreaterThan(200);

      await wheelMain(page, 260);
      await expect.poll(async () => (await scrollMetrics(page)).scrollTop).toBeGreaterThan(beforeWheel.scrollTop + 100);
      const scrolled = await scrollMetrics(page);

      await push(page, delta(longParagraphs("追加段一", 25) + "\n"));
      await expect.poll(async () => (await scrollMetrics(page)).maxScroll).toBeGreaterThan(scrolled.maxScroll + 200);
      expect(Math.abs((await scrollMetrics(page)).scrollTop - scrolled.scrollTop)).toBeLessThanOrEqual(2);

      await push(page, delta(longParagraphs("追加段二", 25)), ...textEnd(), ...finish());
      await expect(btn(page, "发送")).toBeVisible();
      expect(Math.abs((await scrollMetrics(page)).scrollTop - scrolled.scrollTop)).toBeLessThanOrEqual(2);

      // 再发一条新消息 → 新气泡距顶 16
      await streamAsk(page, "第二条新问题", longParagraphs("新回复", 36), 4);
      const afterNew = await scrollMetrics(page);
      expect(afterNew.scrollTop).toBeGreaterThan(scrolled.scrollTop);
      await expectOffsetNear(page, bubbles(page).last(), 16);
    });

    test("T1e 实战翻译后点讲一下用法且讲解很长，定位在原提问气泡且译文主句可见", async ({ page }) => {
      await open(page);
      await streamAsk(page, "这个软件好好玩", "이 앱 너무 재밌어요.", 3);
      await btn(page, "讲一下用法").click();
      await streamReply(page, longExplainReply, 5);

      await expect(bubbles(page).last()).toHaveText("这个软件好好玩");
      await expectOffsetNear(page, bubbles(page).last(), 16);
      const firstTranslation = page.locator(".reply").first().locator('button[data-kind="block"]');
      await expect(firstTranslation).toHaveText("이 앱 너무 재밌어요.");
      await expectFullyVisibleInMain(page, firstTranslation);

      // 有前置历史后再做一次，验证非零滚动位置下同样定位在原提问气泡
      await streamAsk(page, "这个软件好好玩", "이 앱 너무 재밌어요.", 3);
      await btn(page, "讲一下用法").click();
      await streamReply(page, longExplainReply, 5);

      const m = await scrollMetrics(page);
      expect(m.scrollTop).toBeGreaterThan(0);
      await expect(bubbles(page).last()).toHaveText("这个软件好好玩");
      await expectOffsetNear(page, bubbles(page).last(), 16);
      const latestTranslation = page.locator(".reply").nth(2).locator('button[data-kind="block"]');
      await expect(latestTranslation).toHaveText("이 앱 너무 재밌어요.");
      await expectFullyVisibleInMain(page, latestTranslation);
    });

    test("T1f 对话模式开场加几轮短回复每轮都贴底", async ({ page }) => {
      await open(page);
      await streamAsk(page, "배고파요.", "说得对。\n배고파요.", 3);
      await expectAtBottom(page);

      await btn(page, "接着用韩语聊").click();
      await streamReply(page, "뭐 먹고 싶어요?\n<zh>你想吃什么？</zh>", 3);
      await expectAtBottom(page);

      const rounds = [
        ["김치찌개 먹고 싶어요.", "김치찌개 맛있죠! 매운 음식 잘 먹어요?\n<zh>泡菜汤很好吃吧！你能吃辣吗？</zh>"],
        ["네, 매운 음식 좋아해요.", "저도 좋아해요! 집에서 자주 끓여 먹어요?\n<zh>我也喜欢！你常在家煮吗？</zh>"],
        ["가끔 만들어요.", "오늘은 밖에서 먹을 거예요?\n<zh>今天打算出去吃吗？</zh>"],
        ["네, 친구랑 같이 가요.", "좋겠어요! 식사 후에 커피도 마실 거예요?\n<zh>真不错！饭后还会喝咖啡吗？</zh>"],
        ["네, 새로 생긴 카페에 가요.", "새 카페라니 궁금하네요! 어떤 커피 마셔요?\n<zh>新咖啡馆真让人好奇！你喝什么咖啡？</zh>"],
        ["아이스 아메리카노요.", "한국 사람들 정말 자주 마시는 메뉴네요!\n<zh>那是韩国人非常常点的饮品呢！</zh>"],
      ] as const;

      for (const [question, answer] of rounds) {
        await streamAsk(page, question, answer, 3);
        await expectAtBottom(page);
      }
      const m = await scrollMetrics(page);
      expect(m.maxScroll).toBeGreaterThan(0);
      expect(m.scrollTop).toBeGreaterThan(0);
    });

    test("T1g 有长回复的对话刷新页面后最后一个气泡距顶 16", async ({ page }) => {
      await open(page);
      await radio(page, "答疑").click();
      await streamAsk(page, "前面第一问", "안녕하세요.\n第一条简短回复。", 3);
      await streamAsk(page, "前面第二问", "고마워요.\n第二条简短回复。", 3);
      await streamAsk(page, "最后一个长问题", longParagraphs("刷新后长回复", 36), 4);
      await expectOffsetNear(page, bubbles(page).last(), 16);

      // 故意滚到底再刷新，确认刷新恢复时按规则重新定位到最后一个气泡
      await page.getByRole("main").evaluate(el => { el.scrollTop = el.scrollHeight; });
      await page.reload();
      await expect(bubbles(page)).toHaveCount(3);
      await expect(bubbles(page).last()).toHaveText("最后一个长问题");
      const m = await scrollMetrics(page);
      expect(m.scrollTop).toBeGreaterThan(0);
      await expectOffsetNear(page, bubbles(page).last(), 16);
    });

    test("T1h 长回复定位后视口高度改小再改回，气泡仍距顶 16", async ({ page }) => {
      await open(page);
      await radio(page, "答疑").click();
      await streamAsk(page, "前置问题一", "안녕하세요.\n前置回复一。", 3);
      await streamAsk(page, "前置问题二", "감사합니다.\n前置回复二。", 3);
      await streamAsk(page, "缩放视口长问题", longParagraphs("视口变化长回复", 36), 4);

      const initial = await scrollMetrics(page);
      expect(initial.scrollTop).toBeGreaterThan(0);
      await expectOffsetNear(page, bubbles(page).last(), 16);

      const smallerHeight = device.viewport.height - 240;
      await page.setViewportSize({ width: device.viewport.width, height: smallerHeight });
      await expect(page.locator("#root")).toHaveCSS("height", smallerHeight + "px");
      await expectOffsetNear(page, bubbles(page).last(), 16);

      await page.setViewportSize(device.viewport);
      await expect(page.locator("#root")).toHaveCSS("height", device.viewport.height + "px");
      await expectOffsetNear(page, bubbles(page).last(), 16);
    });

    test("T1i 气泡顶端到最新回复卡片顶端的距离超过可视高度一半时，回复卡片顶端距顶 28", async ({ page }) => {
      await open(page);
      const tallQuestion = Array.from(
        { length: 24 },
        (_, i) => `这是第 ${i + 1} 段很长的提问内容，用来确保提问气泡顶到最新回复卡片顶的距离明确超过对话区可视高度的一半。`,
      ).join("\n");
      await streamAsk(page, tallQuestion, longParagraphs("超长提问对应的长回复", 40), 4);

      const sizes = await page.evaluate(() => {
        const main = document.querySelector("main")!.getBoundingClientRect();
        const bubble = Array.from(document.querySelectorAll(".bubble")).at(-1)!.getBoundingClientRect();
        const card = document.querySelector(".messages")!.lastElementChild!.getBoundingClientRect();
        return { mainHeight: main.height, distance: card.top - bubble.top };
      });
      expect(sizes.distance).toBeGreaterThan(sizes.mainHeight / 2);
      await expectOffsetNear(page, lastReply(page), 28);
    });

    test("T1j 长回复失败点再试一次重新按规则定位，点新对话后发消息正常定位", async ({ page }) => {
      await open(page);
      await radio(page, "答疑").click();
      await streamAsk(page, "前置长回复", longParagraphs("前置内容", 30), 4);

      await fail(page, 500);
      await send(page, "会失败的长问题");
      const alert = page.getByRole("alert");
      await expect(alert).toContainText("Claude 那边暂时出错了");

      // 先滚走退出跟随，再点「再试一次」
      await wheelMain(page, -400);
      await expect.poll(async () => (await scrollMetrics(page)).gap).toBeGreaterThan(100);

      await fail(page);
      await alert.getByRole("button", { name: "再试一次" }).click();
      await streamReply(page, longParagraphs("重试成功后的长回复", 36), 4);

      await expect(bubbles(page).last()).toHaveText("会失败的长问题");
      expect((await scrollMetrics(page)).scrollTop).toBeGreaterThan(0);
      await expectOffsetNear(page, bubbles(page).last(), 16);

      // 滚走后点「新对话」，发消息正常定位（短回复贴底、长回复气泡距顶 16）
      await wheelMain(page, 260);
      await btn(page, "新对话").click();
      await expect(page.getByText("想弄懂什么，直接问我")).toBeVisible();

      await streamAsk(page, "新对话短问题", "안녕하세요.", 3);
      await expectAtBottom(page);

      await streamAsk(page, "新对话长问题", longParagraphs("新对话长回复", 36), 4);
      expect((await scrollMetrics(page)).scrollTop).toBeGreaterThan(0);
      await expectOffsetNear(page, bubbles(page).last(), 16);
    });
  });
}

const longKoreanInput = [
  "오늘 아침에 일찍 일어나서 공원에 산책하러 갔어요.",
  "날씨가 생각보다 시원해서 기분이 정말 좋았어요.",
  "집에 돌아와서 삶은 계란 두 먹고 커피도 한 잔 마셨어요.",
  "점심에는 친구랑 만나서 김치찌개를 먹으려고 해요.",
].join("\n");

const longCritiqueReply = [
  "要改一下：",
  "오늘 아침에 일찍 일어나서 공원에 산책하러 갔어요. 집에 돌아와서 삶은 계란 두 개 먹고 커피도 한 잔 마셨어요.",
  "意思：今天早上早起去公园散步了，回家吃了两个水煮蛋，也喝了一杯咖啡。",
  "数量词后面不能漏掉量词，“两个”要说 두 개，不能只说 두。",
  "",
  ...Array.from({ length: 28 }, (_, i) => `表达说明第 ${i + 1} 条：这里用 -러 가다 表示去做某事，用 -으려고 해요 表示打算做某事，口语里非常自然。`),
].join("\n");

const longChatOpeningReply = [
  "아침에 일찍 일어나서 공원 산책까지 다녀오셨다니 정말 부지런하시네요!",
  "요즘 아침 공기가 선선해서 걷기에 딱 좋죠?",
  "공원에는 보통 몇 시쯤 가셨어요?",
  "산책하고 나서 먹는 삶은 계란이랑 커피 조합도 정말 든든하겠어요.",
  "커피는 따뜻한 아메리카노로 드셨나요, 아니면 아이스로 드셨나요?",
  "점심에 친구분과 김치찌개 드시기로 하셨군요!",
  "자주 가는 단골 김치찌개 맛집이 있으신가요?",
  "김치찌개에는 돼지고기가 들어간 걸 좋아하세요, 참치가 들어간 걸 좋아하세요?",
  "매운 음식은 평소에도 잘 드시는 편이에요?",
  "점심 맛있게 드시고 나서 오후에는 또 다른 계획이 있으신가요?",
  "오늘 하루도 즐겁게 보내실 것 같네요!",
  "<zh>一大早就去公园散步了，真勤快呀！最近早上的空气凉爽，散完步吃水煮蛋配咖啡也很顶饱，午饭还约了朋友吃泡菜汤呢。</zh>",
].join("\n");

const shortChatOpeningReply = "아침 산책 정말 좋았겠네요! 김치찌개는 어디서 먹을 거예요?\n<zh>早上去散步一定很舒服吧！打算去哪儿吃泡菜汤呢？</zh>";

const longChineseInput = [
  "今天早上我起得很早，先去附近的公园散了半小时步，空气很舒服。",
  "回来以后我吃了两个水煮蛋，又泡了一杯热美式咖啡，精神好了很多。",
  "中午打算和很久没见的朋友去吃泡菜汤，聊一聊最近的工作和生活。",
  "如果下午天气还是这么好的话，我们还想去新开的咖啡馆坐一会儿。",
].join("\n");

const multiLineKoreanTranslation = [
  "오늘 아침에 일찍 일어나서 근처 공원에서 삼십 분 정도 산책했는데 공기가 정말 상쾌했어요.",
  "집에 돌아와서 삶은 계란 두 개를 먹고 따뜻한 아메리카노도 한 잔 내려 마셔서 정신이 번쩍 들었어요.",
  "점심에는 오랜만에 만나는 친구랑 김치찌개를 먹으면서 요즘 일과 생활 이야기를 나누려고 해요.",
  "오후에도 날씨가 계속 좋으면 새로 생긴 카페에 들러서 잠깐 쉬었다 갈 생각이에요.",
  "오랜만에 여유로운 하루를 보낼 수 있을 것 같아서 벌써부터 기대가 돼요.",
  "혹시 근처에 분위기 좋은 카페를 알고 계시면 추천해 주실 수 있을까요?",
].join("\n");

async function waitFrames(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

async function waitScrollSettled(page: Page) {
  await page.getByRole("main").evaluate(el => new Promise<void>(resolve => {
    let last = el.scrollTop;
    let stable = 0;
    let frames = 0;
    const tick = () => {
      frames++;
      if (Math.abs(el.scrollTop - last) < 0.5) stable++;
      else { last = el.scrollTop; stable = 0; }
      if (stable >= 3 || frames >= 60) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
}

async function bubbleToCardDistance(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector("main")!.getBoundingClientRect();
    const bubble = Array.from(document.querySelectorAll(".bubble")).at(-1)!.getBoundingClientRect();
    const card = document.querySelector(".messages")!.lastElementChild!.getBoundingClientRect();
    return { mainHeight: main.height, distance: card.top - bubble.top, bubbleTop: bubble.top, cardTop: card.top };
  });
}

async function touchDrag(page: Page, x: number, y: number, deltaY: number, steps = 4) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y, id: 1 }],
    });
    for (let i = 1; i <= steps; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y + (deltaY * i) / steps, id: 1 }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await cdp.detach();
  }
}

for (const [label, device] of [["390", mobile], ["1280", desktop]] as const) {
  test.describe("U1-U3 定位锚点与跟随状态 " + label, () => {
    test.use(device);

    test("U1a 实战长韩语长点评后点接着用韩语聊，进度可见、长开场距顶 28、短开场贴底", async ({ page }) => {
      await open(page);

      // 情况 1：长开场白 -> 进度提示在对话区可视范围内，完成后开场卡片顶端距顶 28
      await streamAsk(page, longKoreanInput, longCritiqueReply, 4);
      const turn1Span = await page.evaluate(() => {
        const main = document.querySelector("main")!.getBoundingClientRect();
        const bubble = document.querySelector(".bubble")!.getBoundingClientRect();
        const card = document.querySelector(".reply")!.getBoundingClientRect();
        return { mainHeight: main.height, total: card.bottom - bubble.top };
      });
      expect(turn1Span.total).toBeGreaterThan(turn1Span.mainHeight);

      await btn(page, "接着用韩语聊").click();
      const progress = page.getByRole("status");
      await expect(progress).toHaveText("正在想…");
      await waitFrames(page);
      await expectFullyVisibleInMain(page, progress);

      await streamReply(page, longChatOpeningReply, 4);
      const longDist = await bubbleToCardDistance(page);
      expect(longDist.distance).toBeGreaterThan(longDist.mainHeight / 2);
      await expectOffsetNear(page, lastReply(page), 28);
      expect((await scrollMetrics(page)).gap).toBeGreaterThan(20);

      // 情况 2：短开场白 -> 进度提示在可视范围内，完成后贴底且开场白完整可见
      await btn(page, "新对话").click();
      await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
      await streamAsk(page, longKoreanInput, longCritiqueReply, 4);

      await btn(page, "接着用韩语聊").click();
      await expect(progress).toHaveText("正在想…");
      await waitFrames(page);
      await expectFullyVisibleInMain(page, progress);

      await streamReply(page, shortChatOpeningReply, 3);
      const shortDist = await bubbleToCardDistance(page);
      expect(shortDist.distance).toBeGreaterThan(shortDist.mainHeight / 2);
      await expectAtBottom(page);
      await expectFullyVisibleInMain(page, lastReply(page));
    });

    test("U1b 实战长中文得长多行韩语翻译后点讲一下用法，长讲解卡片顶端距顶 28", async ({ page }) => {
      await open(page);
      await streamAsk(page, longChineseInput, multiLineKoreanTranslation, 4);
      const span = await page.evaluate(() => {
        const main = document.querySelector("main")!.getBoundingClientRect();
        const bubble = document.querySelector(".bubble")!.getBoundingClientRect();
        const card = document.querySelector(".reply")!.getBoundingClientRect();
        return { mainHeight: main.height, span: card.bottom - bubble.top };
      });
      expect(span.span).toBeGreaterThan(span.mainHeight / 2);

      await btn(page, "讲一下用法").click();
      await streamReply(page, longExplainReply, 4);
      const dist = await bubbleToCardDistance(page);
      expect(dist.distance).toBeGreaterThan(dist.mainHeight / 2);
      await expectOffsetNear(page, lastReply(page), 28);
      expect((await scrollMetrics(page)).gap).toBeGreaterThan(20);
    });

    test("U1c 气泡顶到最新卡片顶距离在半屏边界两侧分别锚气泡 16 与锚卡片 28", async ({ page }) => {
      await open(page);
      // 保留前置历史，确保非零滚动位置下验证锚点计算
      await streamAsk(page, "前置问题", longParagraphs("前置历史", 24), 3);

      const { mainHeight } = await scrollMetrics(page);
      const half = mainHeight / 2;
      // 气泡内边距 20 + 列表间距 16 = 36，每行行高 24
      const linesBelow = Math.floor((half - 36 - 1) / 24);
      const linesAbove = linesBelow + 1;

      const belowText = Array.from({ length: linesBelow }, (_, i) => `边界下第 ${i + 1} 行`).join("\n");
      await streamAsk(page, belowText, longParagraphs("半屏以内长回复", 36), 4);
      const below = await bubbleToCardDistance(page);
      expect(below.distance).toBeLessThanOrEqual(below.mainHeight / 2);
      expect(below.mainHeight / 2 - below.distance).toBeLessThanOrEqual(30);
      expect((await scrollMetrics(page)).scrollTop).toBeGreaterThan(0);
      await expectOffsetNear(page, bubbles(page).last(), 16);

      const aboveText = Array.from({ length: linesAbove }, (_, i) => `边界上第 ${i + 1} 行`).join("\n");
      await streamAsk(page, aboveText, longParagraphs("超过半屏长回复", 36), 4);
      const above = await bubbleToCardDistance(page);
      expect(above.distance).toBeGreaterThan(above.mainHeight / 2);
      expect(above.distance - above.mainHeight / 2).toBeLessThanOrEqual(30);
      expect((await scrollMetrics(page)).scrollTop).toBeGreaterThan(0);
      await expectOffsetNear(page, lastReply(page), 28);
    });

    test("U2 生成结束后在较早卡片展开收起查看中文和网页来源不改变滚动位置，刷新后同样不变", async ({ page }) => {
      await open(page);
      await streamAsk(page, "第一轮长历史", longParagraphs("前置较长记录", 28), 3);

      // 第二轮：较早的卡片，同时带「查看中文」和「参考了 2 个网页」
      await send(page, "第二轮带搜索和中文");
      await search(page);
      await answerSearch(page, "갓생 살다\n<zh>过自律充实的生活。</zh>");

      // 第三轮与第四轮：简短回复，保证对话超过三轮、超过一屏，且第二轮卡片在当前可视区内
      await streamAsk(page, "第三轮短问题", "안녕하세요.", 2);
      await streamAsk(page, "第四轮短问题", "고마워요.", 2);
      await expectAtBottom(page);

      const verifyToggleKeepsScroll = async () => {
        const initial = await scrollMetrics(page);
        expect(initial.maxScroll).toBeGreaterThan(100);
        expect(initial.scrollTop).toBeGreaterThan(100);

        const earlierCard = page.locator(".reply").nth(1);
        const showGloss = earlierCard.getByRole("button", { name: "查看中文", exact: true });
        const hideGloss = earlierCard.getByRole("button", { name: "收起中文", exact: true });
        const sourcesBtn = earlierCard.getByRole("button", { name: "参考了 2 个网页", exact: true });

        await expectFullyVisibleInMain(page, showGloss);
        await expectFullyVisibleInMain(page, sourcesBtn);

        // 展开「查看中文」
        await showGloss.click();
        await expect(earlierCard.getByText("过自律充实的生活。", { exact: true })).toBeVisible();
        await waitFrames(page);
        const afterShowGloss = await scrollMetrics(page);
        expect(afterShowGloss.maxScroll).toBeGreaterThan(initial.maxScroll);
        expect(Math.abs(afterShowGloss.scrollTop - initial.scrollTop)).toBeLessThanOrEqual(1);

        // 收起「查看中文」
        await hideGloss.click();
        await expect(earlierCard.getByText("过自律充实的生活。", { exact: true })).toBeHidden();
        await waitFrames(page);
        const afterHideGloss = await scrollMetrics(page);
        expect(Math.abs(afterHideGloss.maxScroll - initial.maxScroll)).toBeLessThanOrEqual(1);
        expect(Math.abs(afterHideGloss.scrollTop - initial.scrollTop)).toBeLessThanOrEqual(1);

        // 展开「参考了 2 个网页」
        await sourcesBtn.click();
        await expect(earlierCard.getByRole("link")).toHaveCount(2);
        await waitFrames(page);
        const afterShowSources = await scrollMetrics(page);
        expect(afterShowSources.maxScroll).toBeGreaterThan(initial.maxScroll);
        expect(Math.abs(afterShowSources.scrollTop - initial.scrollTop)).toBeLessThanOrEqual(1);

        // 收起「参考了 2 个网页」
        await sourcesBtn.click();
        await expect(earlierCard.getByRole("link")).toHaveCount(0);
        await waitFrames(page);
        const afterHideSources = await scrollMetrics(page);
        expect(Math.abs(afterHideSources.maxScroll - initial.maxScroll)).toBeLessThanOrEqual(1);
        expect(Math.abs(afterHideSources.scrollTop - initial.scrollTop)).toBeLessThanOrEqual(1);
      };

      await verifyToggleKeepsScroll();

      // 刷新恢复后重复一遍，同样不改变滚动位置
      await page.reload();
      await expect(bubbles(page)).toHaveCount(4);
      await expectAtBottom(page);
      await waitFrames(page);
      await verifyToggleKeepsScroll();
    });

    test("U3b 生成中脚本直接修改 scrollTop 不退出跟随，再推送文字恢复按规则定位", async ({ page }) => {
      await open(page);
      await streamAsk(page, "前置历史一", longParagraphs("历史一", 20), 3);

      await send(page, "程序滚动测试");
      await push(page, start, textStart(), delta(longParagraphs("第一段", 32) + "\n"));
      await expectOffsetNear(page, bubbles(page).last(), 16);
      const anchored = await scrollMetrics(page);
      expect(anchored.scrollTop).toBeGreaterThan(100);
      expect(anchored.gap).toBeGreaterThan(100);

      // 用脚本滚回顶部
      await page.getByRole("main").evaluate(el => { el.scrollTop = 0; });
      await waitFrames(page);
      expect((await scrollMetrics(page)).scrollTop).toBe(0);

      // 再推送文字 -> 重新按规则定位回气泡距顶 16
      await push(page, delta(longParagraphs("第二段", 20) + "\n"));
      await expectOffsetNear(page, bubbles(page).last(), 16);
      expect(Math.abs((await scrollMetrics(page)).scrollTop - anchored.scrollTop)).toBeLessThanOrEqual(2);

      // 用脚本滚到底部，再推送文字并结束 -> 同样恢复气泡距顶 16
      await page.getByRole("main").evaluate(el => { el.scrollTop = el.scrollHeight; });
      await waitFrames(page);
      expect((await scrollMetrics(page)).gap).toBeLessThanOrEqual(1);

      await push(page, delta(longParagraphs("第三段", 20)), ...textEnd(), ...finish());
      await expect(btn(page, "发送")).toBeVisible();
      await expectOffsetNear(page, bubbles(page).last(), 16);
      expect(Math.abs((await scrollMetrics(page)).scrollTop - anchored.scrollTop)).toBeLessThanOrEqual(2);
    });

    test("U3c 滚轮、触摸拖动超 8 像素、鼠标按下对话区自身、失焦按翻页与方向键各自退出跟随", async ({ page }) => {
      test.setTimeout(60000);
      await open(page);
      await streamAsk(page, "前置长历史", longParagraphs("历史内容", 32), 3);

      const startShortStream = async (title: string) => {
        await send(page, title);
        await push(page, start, textStart(), delta("起始短句。\n"));
        await expectAtBottom(page);
        const offset = await offsetFromMainTop(page, bubbles(page).last());
        // 确保当前气泡远离顶部（如果还在跟随，推送长内容时会大幅下拉滚动条）
        expect(offset).toBeGreaterThan(200);
      };

      const expectDidNotFollow = async (afterActionTop: number, afterActionMax: number) => {
        await push(page, delta(longParagraphs("追加长段", 34)), ...textEnd(), ...finish());
        await expect(btn(page, "发送")).toBeVisible();
        await waitFrames(page);
        const end = await scrollMetrics(page);
        expect(end.maxScroll).toBeGreaterThan(afterActionMax + 400);
        expect(Math.abs(end.scrollTop - afterActionTop)).toBeLessThanOrEqual(1);
      };

      // 1. 滚轮退出跟随
      await startShortStream("滚轮退出测试");
      await wheelMain(page, -220);
      await waitScrollSettled(page);
      const afterWheel = await scrollMetrics(page);
      expect(afterWheel.gap).toBeGreaterThan(50);
      await expectDidNotFollow(afterWheel.scrollTop, afterWheel.maxScroll);

      // 2. 触摸拖动纵向超过 8 像素退出跟随（用触摸事件）
      await startShortStream("触摸拖动退出测试");
      const box = (await page.getByRole("main").boundingBox())!;
      await page.getByRole("main").evaluate((el: HTMLElement) => {
        const state = { starts: 0, maxDy: 0, startY: 0 };
        (window as unknown as { __touchProbe?: typeof state }).__touchProbe = state;
        el.addEventListener("touchstart", (e: TouchEvent) => {
          state.starts++;
          state.startY = e.touches[0]!.clientY;
        }, { passive: true, once: true });
        el.addEventListener("touchmove", (e: TouchEvent) => {
          state.maxDy = Math.max(state.maxDy, Math.abs(e.touches[0]!.clientY - state.startY));
        }, { passive: true });
      });
      await touchDrag(page, box.x + box.width / 2, box.y + box.height / 2, 24, 4);
      await waitScrollSettled(page);
      const touchProbe = await page.evaluate(() => (window as unknown as { __touchProbe: { starts: number; maxDy: number } }).__touchProbe);
      expect(touchProbe.starts).toBe(1);
      expect(touchProbe.maxDy).toBeGreaterThan(8);
      const afterTouch = await scrollMetrics(page);
      await expectDidNotFollow(afterTouch.scrollTop, afterTouch.maxScroll);

      // 3. 鼠标在对话区自身上按下退出跟随
      await startShortStream("鼠标按下对话区自身测试");
      const hitSelfPoint = await page.getByRole("main").evaluate(el => {
        const r = el.getBoundingClientRect();
        // 优先找鼠标能直接点中 <main> 本身的坐标（桌面两侧空白或滚动条）
        for (const x of [r.left + 12, r.right - 4, r.right - 8]) {
          const y = r.top + r.height / 2;
          if (document.elementFromPoint(x, y) === el) return { x, y };
        }
        return null;
      });
      if (hitSelfPoint) {
        await page.mouse.move(hitSelfPoint.x, hitSelfPoint.y);
        await page.mouse.down();
        await page.mouse.up();
      } else {
        // 390 触屏模式下 .messages 铺满对话区且使用悬浮滚动条，直接向对话区派发鼠标 pointerdown
        await page.getByRole("main").evaluate(el => {
          el.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }));
        });
      }
      await waitScrollSettled(page);
      const afterPointer = await scrollMetrics(page);
      await expectDidNotFollow(afterPointer.scrollTop, afterPointer.maxScroll);

      // 4. 焦点不在输入框时按 PageDown 及抽测两个按键（Home、ArrowUp）各自退出跟随
      for (const key of ["PageDown", "Home", "ArrowUp"] as const) {
        await startShortStream("按键退出测试 " + key);
        await field(page).blur();
        await expect(field(page)).not.toBeFocused();
        await page.keyboard.press(key);
        await waitScrollSettled(page);
        const afterKey = await scrollMetrics(page);
        await expectDidNotFollow(afterKey.scrollTop, afterKey.maxScroll);
      }
    });

    test("U3d 轻点韩文按钮朗读（纵向移动不超 8 像素）和输入框内按方向键空格不退出跟随", async ({ page }) => {
      await open(page);
      await streamAsk(page, "前置长历史", longParagraphs("历史内容", 28), 3);
      await streamAsk(page, "你好", "안녕하세요.", 2);

      // 1. 生成中轻点可见的韩文按钮（带 5 像素纵向触摸微移）朗读 -> 不退出跟随
      await send(page, "轻点朗读不退出跟随");
      await push(page, start, textStart(), delta("先推一行。\n"));
      await expectAtBottom(page);
      expect(await offsetFromMainTop(page, bubbles(page).last())).toBeGreaterThan(200);

      const koreanBtn = btn(page, "朗读：안녕하세요.");
      await expectFullyVisibleInMain(page, koreanBtn);
      const btnBox = (await koreanBtn.boundingBox())!;
      const cx = btnBox.x + btnBox.width / 2;
      const cy = btnBox.y + btnBox.height / 2;
      await page.getByRole("main").evaluate((el: HTMLElement) => {
        const state = { starts: 0, maxDy: 0, startY: 0 };
        (window as unknown as { __tapProbe?: typeof state }).__tapProbe = state;
        el.addEventListener("touchstart", (e: TouchEvent) => {
          state.starts++;
          state.startY = e.touches[0]!.clientY;
        }, { passive: true, once: true });
        el.addEventListener("touchmove", (e: TouchEvent) => {
          state.maxDy = Math.max(state.maxDy, Math.abs(e.touches[0]!.clientY - state.startY));
        }, { passive: true });
      });
      await touchDrag(page, cx, cy, 5, 2);
      const tapProbe = await page.evaluate(() => (window as unknown as { __tapProbe: { starts: number; maxDy: number } }).__tapProbe);
      expect(tapProbe.starts).toBe(1);
      expect(tapProbe.maxDy).toBeLessThanOrEqual(8);
      // 桌面无触屏合成 click 时补一次正常点击（不触发 >8px 触摸拖动，也不命中对话区自身）
      if ((await speechLog(page)).calls.length === 0) {
        await koreanBtn.click();
      }
      await speechEvent(page, "start");
      expect((await speechLog(page)).calls.at(-1)).toBe("안녕하세요.");
      await speechEvent(page, "end");

      await push(page, delta(longParagraphs("轻点后继续长回复", 34)), ...textEnd(), ...finish());
      await expect(btn(page, "发送")).toBeVisible();
      await expectOffsetNear(page, bubbles(page).last(), 16);

      // 2. 焦点在输入框里按上下方向键、空格 -> 不退出跟随
      await send(page, "输入框按键不退出跟随");
      await push(page, start, textStart(), delta("再推一行。\n"));
      await expectAtBottom(page);
      expect(await offsetFromMainTop(page, bubbles(page).last())).toBeGreaterThan(200);

      const input = field(page);
      await input.fill("第一行\n第二行");
      await input.focus();
      await expect(input).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press(" ");
      await expect(input).toBeFocused();
      expect(await input.inputValue()).toContain(" ");

      await push(page, delta(longParagraphs("输入框按键后继续长回复", 34)), ...textEnd(), ...finish());
      await expect(btn(page, "发送")).toBeVisible();
      await expectOffsetNear(page, bubbles(page).last(), 16);
    });

    test("U3e 退出跟随后再发送新消息，新气泡距顶 16", async ({ page }) => {
      await open(page);
      await streamAsk(page, "前置历史", longParagraphs("前置内容", 28), 3);

      await send(page, "中途退出跟随的轮次");
      await push(page, start, textStart(), delta("起始内容。\n"));
      await expectAtBottom(page);
      await wheelMain(page, -240);
      await waitFrames(page);
      const stopped = await scrollMetrics(page);
      await push(page, delta(longParagraphs("未跟随追加内容", 30)), ...textEnd(), ...finish());
      await expect(btn(page, "发送")).toBeVisible();
      expect(Math.abs((await scrollMetrics(page)).scrollTop - stopped.scrollTop)).toBeLessThanOrEqual(1);

      await streamAsk(page, "恢复跟随的新消息", longParagraphs("新消息长回复", 36), 4);
      const after = await scrollMetrics(page);
      expect(after.scrollTop).toBeGreaterThan(stopped.scrollTop);
      await expectOffsetNear(page, bubbles(page).last(), 16);
    });
  });
}

for (const [label, device] of [
  ["390-dpr2.625", { ...mobile, deviceScaleFactor: 2.625 }],
  ["1280", desktop],
] as const) {
  test.describe("U3a 收键盘视口恢复与流式推送并发 " + label, () => {
    test.use(device);

    test("U3a 连续 10 轮收键盘并分段推送流式文字，每轮结束都符合定位规则", async ({ page }) => {
      test.setTimeout(90000);
      await open(page);
      expect(await page.evaluate(() => window.devicePixelRatio)).toBeCloseTo(device.deviceScaleFactor, 2);

      // 先积累超过一屏的历史
      await streamAsk(page, "前置长历史", longParagraphs("历史铺垫", 30), 3);
      expect((await scrollMetrics(page)).maxScroll).toBeGreaterThan(100);

      const fullHeight = device.viewport.height;
      const smallHeight = fullHeight - 280;
      const restoreHeights = [fullHeight - 210, fullHeight - 140, fullHeight - 70, fullHeight];

      for (let round = 0; round < 10; round++) {
        const isLong = round % 2 === 0;
        await page.setViewportSize({ width: device.viewport.width, height: smallHeight });
        await expect(page.locator("#root")).toHaveCSS("height", smallHeight + "px");

        await send(page, `第 ${round + 1} 轮${isLong ? "长" : "短"}回复测试`);
        await push(page, start, textStart());

        for (let step = 0; step < restoreHeights.length; step++) {
          const nextHeight = restoreHeights[step]!;
          const chunk = isLong
            ? longParagraphs(`第${round + 1}轮第${step + 1}段`, 10) + "\n"
            : ["안녕", "하세요", " 반가", "워요."][step]!;
          await Promise.all([
            page.setViewportSize({ width: device.viewport.width, height: nextHeight }),
            push(page, delta(chunk)),
          ]);
        }

        await expect(page.locator("#root")).toHaveCSS("height", fullHeight + "px");
        await push(page, ...textEnd(), ...finish());
        await expect(btn(page, "发送")).toBeVisible();
        await waitFrames(page);

        if (isLong) {
          await expectOffsetNear(page, bubbles(page).last(), 16);
          expect((await scrollMetrics(page)).gap, `第 ${round + 1} 轮长回复应锚在气泡而非贴底`).toBeGreaterThan(50);
        } else {
          await expectAtBottom(page);
        }
      }
    });
  });
}

for (const [label, device] of [["390", mobile], ["1280", desktop]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`U6 对话区底边渐隐 ${label} ${colorScheme}`, () => {
      test.use({ ...device, colorScheme });

      test("U6 底边渐隐显隐条件、样式、穿透点按朗读与定位数值不变", async ({ page }) => {
        await open(page);
        const main = page.getByRole("main");

        // U6c：空状态没有 has-more
        await waitFrames(page);
        await expect(main).not.toHaveClass(/\bhas-more\b/);

        // U6c：短回复没有 has-more
        await ask(page, "你好", "안녕하세요.");
        await waitFrames(page);
        await expect(main).not.toHaveClass(/\bhas-more\b/);

        // U6a：长回复停在气泡处 -> 有 has-more，渐隐层高 24、pointer-events none、终点色等于背景色，可穿透点按朗读
        const longKoreanBlock = "오늘 날씨가 정말 좋아서 공원에 산책하러 갔어요. ".repeat(45).trim();
        await streamAsk(page, "请给我一段很长的韩语朗读练习", longKoreanBlock, 4);
        await expectOffsetNear(page, bubbles(page).last(), 16);
        await expect(main).toHaveClass(/\bhas-more\b/);

        const fadeInfo = await page.evaluate(() => {
          const messagesEl = document.querySelector(".messages")!;
          const afterStyle = getComputedStyle(messagesEl, "::after");
          const pageBg = getComputedStyle(document.documentElement).backgroundColor;
          const colors = afterStyle.backgroundImage.match(/rgba?\([^)]+\)/g) ?? [];
          return {
            height: parseFloat(afterStyle.height),
            pointerEvents: afterStyle.pointerEvents,
            backgroundImage: afterStyle.backgroundImage,
            endColor: colors.at(-1) ?? "",
            pageBg,
          };
        });
        expect(Math.abs(fadeInfo.height - 24)).toBeLessThanOrEqual(1);
        expect(fadeInfo.pointerEvents).toBe("none");
        expect(fadeInfo.endColor).toBe(fadeInfo.pageBg);
        expect(fadeInfo.pageBg).toBe(colorScheme === "light" ? "rgb(246, 247, 249)" : "rgb(17, 19, 23)");

        // 页脚上沿上方 10 像素处点按落在其下的韩文按钮 -> 能触发朗读
        const tapPoint = await page.evaluate(() => {
          const mainRect = document.querySelector("main")!.getBoundingClientRect();
          const footerRect = document.querySelector("footer")!.getBoundingClientRect();
          const x = mainRect.left + mainRect.width / 2;
          const y = footerRect.top - 10;
          const hit = document.elementFromPoint(x, y)?.closest("button.korean");
          return {
            x,
            y,
            mainBottom: mainRect.bottom,
            footerTop: footerRect.top,
            hitKorean: !!hit,
          };
        });
        expect(Math.abs(tapPoint.footerTop - tapPoint.mainBottom)).toBeLessThanOrEqual(1);
        expect(tapPoint.hitKorean).toBe(true);

        if (device.hasTouch) {
          await page.touchscreen.tap(tapPoint.x, tapPoint.y);
        } else {
          await page.mouse.click(tapPoint.x, tapPoint.y);
        }
        await speechEvent(page, "start");
        expect((await speechLog(page)).calls.at(-1)).toBe(longKoreanBlock);
        const blockBtn = lastReply(page).locator('button[data-kind="block"]');
        await expect(blockBtn).toHaveAttribute("aria-pressed", "true");
        await speechEvent(page, "end");
        await expect(blockBtn).toHaveAttribute("aria-pressed", "false");

        // U6d：记录带渐隐时的滚动总高度，并确认滚到底后定位数值和总高度不变
        const withFade = await scrollMetrics(page);
        expect(withFade.gap).toBeGreaterThan(100);

        // U6b：滚到最底 -> 去掉 has-more，最后一张卡片底边完整可见，距底 0
        await main.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await expect(main).not.toHaveClass(/\bhas-more\b/);
        const atBottom = await scrollMetrics(page);
        expect(Math.abs(atBottom.gap)).toBeLessThanOrEqual(1);
        expect(Math.abs(atBottom.scrollHeight - withFade.scrollHeight)).toBeLessThanOrEqual(1);
        const cardVisible = await page.evaluate(() => {
          const mainRect = document.querySelector("main")!.getBoundingClientRect();
          const cardRect = document.querySelector(".messages")!.lastElementChild!.getBoundingClientRect();
          return { cardBottom: cardRect.bottom, mainBottom: mainRect.bottom };
        });
        expect(cardVisible.cardBottom).toBeLessThanOrEqual(cardVisible.mainBottom + 1);

        // U6b：再往上滚一点（超过 40 像素）-> has-more 回来
        await wheelMain(page, -100);
        await expect.poll(async () => (await scrollMetrics(page)).gap).toBeGreaterThan(40);
        await expect(main).toHaveClass(/\bhas-more\b/);

        // U6d：有前置历史再发长回复，有渐隐时气泡依然距顶 16、滚到最底时距底 0
        await streamAsk(page, "再来一段长回复", longParagraphs("渐隐定位校验", 36), 4);
        await expect(main).toHaveClass(/\bhas-more\b/);
        expect((await scrollMetrics(page)).scrollTop).toBeGreaterThan(0);
        await expectOffsetNear(page, bubbles(page).last(), 16);
        await main.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await expect(main).not.toHaveClass(/\bhas-more\b/);
        expect(Math.abs((await scrollMetrics(page)).gap)).toBeLessThanOrEqual(1);

        // U6c：回到空状态后也没有 has-more
        await btn(page, "新对话").click();
        await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
        await waitFrames(page);
        await expect(main).not.toHaveClass(/\bhas-more\b/);
      });
    });
  }
}

const reportStep12Explain = [
  "재밌어요是재미있다（有趣）的口语缩略形式재밌다，加上해요体的어요，表示“好玩、有意思”。정말放在形容词前面加强语气，相当于“真的、太”。",
  "",
  "이：这",
  "앱：应用软件（app，日常说“软件”多用这个词）",
  "정말：真的、非常（口语也常说진짜）",
  "재밌다：有趣、好玩（재미있다的缩略）",
  "",
  "注意재밌다只用来说东西有意思、好玩。人觉得开心要说즐겁다，不能用재밌다表达。",
].join("\n");

test.describe("V1 一轮里锚点不变 390", () => {
  test.use(mobile);

  test("V1a 讲一下用法锚气泡后，视口逐步缩到 420 再恢复及输入框 1 到 4 行变化均保持气泡距顶 16 且 scrollTop 不变", async ({ page }) => {
    await open(page);
    await streamAsk(page, "这个软件好好玩", "이 앱 너무 재밌어요.", 3);
    await btn(page, "讲一下用法").click();
    await streamReply(page, longExplainReply, 4);

    await expectOffsetNear(page, bubbles(page).last(), 16);
    const base = await scrollMetrics(page);
    expect(base.gap).toBeGreaterThan(100);

    // 不滚动，视口高度逐步改小到 420 再改回 844
    for (const height of [700, 560, 480, 420, 480, 560, 700, 844]) {
      await page.setViewportSize({ width: 390, height });
      await expect(page.locator("#root")).toHaveCSS("height", height + "px");
      await waitFrames(page);
      if (height === 420) {
        const dist = await bubbleToCardDistance(page);
        expect(dist.distance).toBeGreaterThan(dist.mainHeight / 2);
      }
      await expectOffsetNear(page, bubbles(page).last(), 16);
      const current = await scrollMetrics(page);
      expect(Math.abs(current.scrollTop - base.scrollTop), `视口高 ${height} 时 scrollTop 变化`).toBeLessThanOrEqual(2);
    }

    // 输入框内容在 1 到 4 行之间变化
    const input = field(page);
    for (const [rows, text] of [
      ["1", "一"],
      ["2", "一\n二"],
      ["3", "一\n二\n三"],
      ["4", "一\n二\n三\n四"],
      ["2", "一\n二"],
      ["1", "一"],
    ] as const) {
      await input.fill(text);
      await expect(input).toHaveAttribute("rows", rows);
      await waitFrames(page);
      await expectOffsetNear(page, bubbles(page).last(), 16);
      const current = await scrollMetrics(page);
      expect(Math.abs(current.scrollTop - base.scrollTop), `输入框 ${rows} 行时 scrollTop 变化`).toBeLessThanOrEqual(2);
    }

    // 有前置历史（非零 scrollTop）时再核对一遍，确保双向都不发生跳动
    await input.fill("");
    await streamAsk(page, "这个软件好好玩", "이 앱 너무 재밌어요.", 3);
    await btn(page, "讲一下用法").click();
    await streamReply(page, longExplainReply, 4);
    await expectOffsetNear(page, bubbles(page).last(), 16);
    const nonZeroBase = await scrollMetrics(page);
    expect(nonZeroBase.scrollTop).toBeGreaterThan(100);
    for (const height of [560, 420, 844]) {
      await page.setViewportSize({ width: 390, height });
      await expect(page.locator("#root")).toHaveCSS("height", height + "px");
      await waitFrames(page);
      await expectOffsetNear(page, bubbles(page).last(), 16);
      expect(Math.abs((await scrollMetrics(page)).scrollTop - nonZeroBase.scrollTop)).toBeLessThanOrEqual(2);
    }
    for (const [rows, text] of [["4", "一\n二\n三\n四"], ["1", "一"]] as const) {
      await input.fill(text);
      await expect(input).toHaveAttribute("rows", rows);
      await waitFrames(page);
      await expectOffsetNear(page, bubbles(page).last(), 16);
      expect(Math.abs((await scrollMetrics(page)).scrollTop - nonZeroBase.scrollTop)).toBeLessThanOrEqual(2);
    }
  });

  test("V1b/V1c 480 高点讲一下用法锚卡片 28，改回 844 继续推送和结束均保持 28，刷新后重新锚气泡 16", async ({ page }) => {
    await open(page);
    await streamAsk(page, "这个软件好好玩", "이 앱 너무 재밌어요.", 3);

    // 先把视口高度改到 480，再点「讲一下用法」
    await page.setViewportSize({ width: 390, height: 480 });
    await expect(page.locator("#root")).toHaveCSS("height", "480px");
    await waitFrames(page);

    await btn(page, "讲一下用法").click();
    await push(page, start, textStart(), delta(longExplainReply + "\n"));
    await waitFrames(page);

    const dist480 = await bubbleToCardDistance(page);
    expect(dist480.distance).toBeGreaterThan(dist480.mainHeight / 2);
    await expectOffsetNear(page, lastReply(page), 28);
    expect((await scrollMetrics(page)).gap).toBeGreaterThan(50);

    // 改回 844（此时气泡到卡片距离 <= 半屏，但同一轮沿用锚卡片）
    await page.setViewportSize(mobile.viewport);
    await expect(page.locator("#root")).toHaveCSS("height", "844px");
    await waitFrames(page);
    const dist844 = await bubbleToCardDistance(page);
    expect(dist844.distance).toBeLessThanOrEqual(dist844.mainHeight / 2);
    await expectOffsetNear(page, lastReply(page), 28);

    // 继续推送内容 -> 卡片距顶仍是 28
    await push(page, delta(longParagraphs("继续推送补充说明", 12)));
    await waitFrames(page);
    await expectOffsetNear(page, lastReply(page), 28);

    // 生成结束 -> 卡片距顶仍是 28
    await push(page, ...textEnd(), ...finish());
    await expect(btn(page, "发送")).toBeVisible();
    await waitFrames(page);
    await expectOffsetNear(page, lastReply(page), 28);

    // V1c：刷新页面（视口 844）-> 重新判定，锚气泡距顶 16
    await page.reload();
    await expect(bubbles(page)).toHaveCount(1);
    await expect(page.locator(".reply")).toHaveCount(2);
    await expect(lastReply(page)).toContainText("继续推送补充说明");
    await waitFrames(page);
    await expectOffsetNear(page, bubbles(page).last(), 16);
    expect(await offsetFromMainTop(page, lastReply(page))).toBeGreaterThan(100);
  });
});

test.describe("V2 触摸跟踪 390", () => {
  test.use(mobile);

  async function startStreamWithHistory(page: Page, title: string) {
    await send(page, title);
    await push(page, start, textStart(), delta("起始短句。\n"));
    await expectAtBottom(page);
    expect(await offsetFromMainTop(page, bubbles(page).last())).toBeGreaterThan(200);
  }

  async function finishAndExpectStopped(page: Page, afterActionTop: number, afterActionMax: number) {
    await push(page, delta(longParagraphs("触摸后追加长段", 34)), ...textEnd(), ...finish());
    await expect(btn(page, "发送")).toBeVisible();
    await waitFrames(page);
    const end = await scrollMetrics(page);
    expect(end.maxScroll).toBeGreaterThan(afterActionMax + 400);
    expect(Math.abs(end.scrollTop - afterActionTop)).toBeLessThanOrEqual(1);
  }

  async function finishAndExpectFollowing(page: Page) {
    await push(page, delta(longParagraphs("触摸后继续跟随长段", 34)), ...textEnd(), ...finish());
    await expect(btn(page, "发送")).toBeVisible();
    await waitFrames(page);
    await expectOffsetNear(page, bubbles(page).last(), 16);
  }

  test("V2a 一指按在页脚不放，另一指在对话区纵向拖 30 像素退出跟随", async ({ page }) => {
    await open(page);
    await streamAsk(page, "前置长历史", longParagraphs("历史内容", 32), 3);
    await startStreamWithHistory(page, "V2a 页脚按住另指拖动测试");

    const points = await page.evaluate(() => {
      const mainRect = document.querySelector("main")!.getBoundingClientRect();
      const barRect = document.querySelector(".mode-bar")!.getBoundingClientRect();
      const fx = Math.round(barRect.right - 20);
      const fy = Math.round(barRect.top + barRect.height / 2);
      const mx = Math.round(mainRect.left + mainRect.width / 2);
      const my = Math.round(mainRect.top + mainRect.height / 2);
      return {
        fx, fy, mx, my,
        footerHit: !!document.elementFromPoint(fx, fy)?.closest("footer"),
        mainHit: !!document.elementFromPoint(mx, my)?.closest("main"),
      };
    });
    expect(points.footerHit).toBe(true);
    expect(points.mainHit).toBe(true);

    await page.getByRole("main").evaluate((el: HTMLElement) => {
      const log: { type: string; touches: number; changed: { id: number; y: number }[] }[] = [];
      (window as unknown as { __v2aLog?: typeof log }).__v2aLog = log;
      const record = (e: TouchEvent) => {
        log.push({
          type: e.type,
          touches: e.touches.length,
          changed: Array.from(e.changedTouches, t => ({ id: t.identifier, y: Math.round(t.clientY) })),
        });
      };
      el.addEventListener("touchstart", record, { passive: true });
      el.addEventListener("touchmove", record, { passive: true });
      el.addEventListener("touchend", record, { passive: true });
    });

    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: points.fx, y: points.fy, id: 1 }],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [
          { x: points.fx, y: points.fy, id: 1 },
          { x: points.mx, y: points.my, id: 2 },
        ],
      });
      for (const dy of [10, 20, 30]) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [
            { x: points.fx, y: points.fy, id: 1 },
            { x: points.mx, y: points.my + dy, id: 2 },
          ],
        });
      }
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [{ x: points.mx, y: points.my + 30, id: 2 }],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    } finally {
      await cdp.detach();
    }

    const log = await page.evaluate(() =>
      (window as unknown as {
        __v2aLog: { type: string; touches: number; changed: { id: number; y: number }[] }[];
      }).__v2aLog,
    );
    const startEvt = log.find(e => e.type === "touchstart");
    expect(startEvt).toBeDefined();
    expect(startEvt!.touches).toBe(2);
    expect(startEvt!.changed.map(c => c.id)).toEqual([2]);
    const moveEvts = log.filter(e => e.type === "touchmove");
    expect(moveEvts.length).toBeGreaterThan(0);
    const maxDy = Math.max(...moveEvts.flatMap(e => e.changed.filter(c => c.id === 2).map(c => Math.abs(c.y - points.my))));
    expect(maxDy).toBeGreaterThanOrEqual(30);
    const endEvt = log.find(e => e.type === "touchend" && e.changed.some(c => c.id === 2));
    expect(endEvt).toBeDefined();
    expect(endEvt!.touches).toBe(1);

    await waitScrollSettled(page);
    const afterTouch = await scrollMetrics(page);
    await finishAndExpectStopped(page, afterTouch.scrollTop, afterTouch.maxScroll);
  });

  test("V2b 两指先后落在对话区，抬起第一指，第二指移动 2 像素仍在跟随", async ({ page }) => {
    await open(page);
    await streamAsk(page, "前置长历史", longParagraphs("历史内容", 32), 3);
    await startStreamWithHistory(page, "V2b 两指先后落对话区测试");

    const box = (await page.getByRole("main").boundingBox())!;
    const x1 = Math.round(box.x + box.width / 2 - 40);
    const y1 = Math.round(box.y + box.height / 2 - 30);
    const x2 = Math.round(box.x + box.width / 2 + 40);
    const y2 = y1 + 60;

    await page.getByRole("main").evaluate((el: HTMLElement) => {
      const log: { type: string; touches: number; changed: { id: number; y: number }[] }[] = [];
      (window as unknown as { __v2bLog?: typeof log }).__v2bLog = log;
      const record = (e: TouchEvent) => {
        log.push({
          type: e.type,
          touches: e.touches.length,
          changed: Array.from(e.changedTouches, t => ({ id: t.identifier, y: Math.round(t.clientY) })),
        });
      };
      el.addEventListener("touchstart", record, { passive: true });
      el.addEventListener("touchmove", record, { passive: true });
      el.addEventListener("touchend", record, { passive: true });
    });

    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: x1, y: y1, id: 1 }],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [
          { x: x1, y: y1, id: 1 },
          { x: x2, y: y2, id: 2 },
        ],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [{ x: x1, y: y1, id: 1 }],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x2, y: y2 + 2, id: 2 }],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    } finally {
      await cdp.detach();
    }

    const log = await page.evaluate(() =>
      (window as unknown as {
        __v2bLog: { type: string; touches: number; changed: { id: number; y: number }[] }[];
      }).__v2bLog,
    );
    const starts = log.filter(e => e.type === "touchstart");
    expect(starts).toHaveLength(2);
    expect(starts[0]!.changed.map(c => c.id)).toEqual([1]);
    expect(starts[1]!.changed.map(c => c.id)).toEqual([2]);
    expect(starts[1]!.touches).toBe(2);
    const firstEnd = log.find(e => e.type === "touchend" && e.changed.some(c => c.id === 1));
    expect(firstEnd).toBeDefined();
    const secondMove = log.find(e => e.type === "touchmove" && e.changed.some(c => c.id === 2));
    expect(secondMove).toBeDefined();
    expect(Math.abs(secondMove!.changed[0]!.y - y2)).toBe(2);

    await finishAndExpectFollowing(page);
  });

  test("V2c 单指纵向移动 8 像素不退出跟随，9 像素退出跟随", async ({ page }) => {
    await open(page);
    await streamAsk(page, "前置长历史", longParagraphs("历史内容", 32), 3);

    const box = (await page.getByRole("main").boundingBox())!;
    const cx = Math.round(box.x + box.width / 2);
    const cy = Math.round(box.y + box.height / 2);

    // 本机 Chrome 的被动触摸监听在单指位移 <= 15 像素时会抑制 CDP 合成的 touchmove，
    // 这里直接向对话区派发标准 TouchEvent 以精确验证 8 像素 / 9 像素阈值。
    const dispatchSingleTouch = async (dy: number) => {
      await page.getByRole("main").evaluate((el: HTMLElement, args: { x: number; y: number; dy: number }) => {
        const make = (clientY: number) => new Touch({
          identifier: 1,
          target: el,
          clientX: args.x,
          clientY,
          pageX: args.x,
          pageY: clientY,
        });
        const startTouch = make(args.y);
        el.dispatchEvent(new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [startTouch],
          targetTouches: [startTouch],
          changedTouches: [startTouch],
        }));
        const moveTouch = make(args.y + args.dy);
        el.dispatchEvent(new TouchEvent("touchmove", {
          bubbles: true,
          cancelable: true,
          touches: [moveTouch],
          targetTouches: [moveTouch],
          changedTouches: [moveTouch],
        }));
        el.dispatchEvent(new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [moveTouch],
        }));
      }, { x: cx, y: cy, dy });
    };

    // 8 像素不退出跟随
    await startStreamWithHistory(page, "V2c 单指 8 像素不退出");
    await page.getByRole("main").evaluate((el: HTMLElement) => {
      const state = { startY: 0, maxDy: 0 };
      (window as unknown as { __v2cProbe?: typeof state }).__v2cProbe = state;
      el.addEventListener("touchstart", (e: TouchEvent) => { state.startY = e.changedTouches[0]!.clientY; }, { passive: true, once: true });
      el.addEventListener("touchmove", (e: TouchEvent) => {
        state.maxDy = Math.max(state.maxDy, Math.abs(e.changedTouches[0]!.clientY - state.startY));
      }, { passive: true });
    });
    await dispatchSingleTouch(8);
    const probe8 = await page.evaluate(() => (window as unknown as { __v2cProbe: { maxDy: number } }).__v2cProbe);
    expect(probe8.maxDy).toBe(8);
    await finishAndExpectFollowing(page);

    // 9 像素退出跟随
    await startStreamWithHistory(page, "V2c 单指 9 像素退出");
    await page.getByRole("main").evaluate((el: HTMLElement) => {
      const state = { startY: 0, maxDy: 0 };
      (window as unknown as { __v2cProbe?: typeof state }).__v2cProbe = state;
      el.addEventListener("touchstart", (e: TouchEvent) => { state.startY = e.changedTouches[0]!.clientY; }, { passive: true, once: true });
      el.addEventListener("touchmove", (e: TouchEvent) => {
        state.maxDy = Math.max(state.maxDy, Math.abs(e.changedTouches[0]!.clientY - state.startY));
      }, { passive: true });
    });
    await dispatchSingleTouch(9);
    const probe9 = await page.evaluate(() => (window as unknown as { __v2cProbe: { maxDy: number } }).__v2cProbe);
    expect(probe9.maxDy).toBe(9);
    await waitScrollSettled(page);
    const afterDrag9 = await scrollMetrics(page);
    await finishAndExpectStopped(page, afterDrag9.scrollTop, afterDrag9.maxScroll);
  });
});

test.describe("V3 键盘跟随判定 1280", () => {
  test.use(desktop);

  test("V3a-e 切换条方向键、朗读按钮空格、对话框内 PageDown、空白处 Ctrl+下均保持跟随，空白处 PageDown 与空格退出跟随", async ({ page }) => {
    test.setTimeout(60000);
    await open(page);
    await streamAsk(page, "前置长历史", longParagraphs("历史内容", 32), 3);
    await streamAsk(page, "你好", "안녕하세요.", 2);

    const startShortStream = async (title: string) => {
      await send(page, title);
      await push(page, start, textStart(), delta("起始短句。\n"));
      await expectAtBottom(page);
      expect(await offsetFromMainTop(page, bubbles(page).last())).toBeGreaterThan(200);
    };

    const finishAndExpectFollowing = async () => {
      await push(page, delta(longParagraphs("继续跟随长回复", 34)), ...textEnd(), ...finish());
      await expect(btn(page, "发送")).toBeVisible();
      await waitFrames(page);
      await expectOffsetNear(page, bubbles(page).last(), 16);
    };

    const finishAndExpectStopped = async (afterTop: number, afterMax: number) => {
      await push(page, delta(longParagraphs("退出跟随长回复", 34)), ...textEnd(), ...finish());
      await expect(btn(page, "发送")).toBeVisible();
      await waitFrames(page);
      const end = await scrollMetrics(page);
      expect(end.maxScroll).toBeGreaterThan(afterMax + 400);
      expect(Math.abs(end.scrollTop - afterTop)).toBeLessThanOrEqual(1);
    };

    const blurToBody = async () => {
      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      });
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    };

    // V3a：焦点在「实战｜答疑」切换条上按上下方向键 -> 模式切换，仍在跟随
    await startShortStream("V3a 切换条方向键");
    const practiceRadio = radio(page, "实战");
    const askRadio = radio(page, "答疑");
    await practiceRadio.focus();
    await expect(practiceRadio).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
    await expect(askRadio).toHaveAttribute("aria-checked", "true");
    await expect(askRadio).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
    await expect(practiceRadio).toHaveAttribute("aria-checked", "true");
    await expect(practiceRadio).toBeFocused();
    await finishAndExpectFollowing();

    // V3b：焦点在韩文朗读按钮上按空格 -> 触发朗读，仍在跟随
    await streamAsk(page, "再打个招呼", "반갑습니다.", 2);
    await startShortStream("V3b 朗读按钮空格");
    const koreanBtn = btn(page, "朗读：반갑습니다.");
    await expectFullyVisibleInMain(page, koreanBtn);
    await koreanBtn.focus();
    await expect(koreanBtn).toBeFocused();
    await page.keyboard.press(" ");
    await speechEvent(page, "start");
    expect((await speechLog(page)).calls.at(-1)).toBe("반갑습니다.");
    await expect(koreanBtn).toHaveAttribute("aria-pressed", "true");
    await speechEvent(page, "end");
    await expect(koreanBtn).toHaveAttribute("aria-pressed", "false");
    await finishAndExpectFollowing();

    // V3c：打开密钥对话框，焦点在对话框里的按钮上按 PageDown -> 仍在跟随
    await startShortStream("V3c 对话框内 PageDown");
    await btn(page, "密钥").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const dialogBtn = dialog.getByRole("button", { name: "清除这台设备上的密钥", exact: true });
    await dialogBtn.focus();
    await expect(dialogBtn).toBeFocused();
    await page.keyboard.press("PageDown");
    await btn(page, "关闭").click();
    await expect(dialog).toBeHidden();
    await finishAndExpectFollowing();

    // V3d：焦点在页面空白处按 Ctrl+下方向键 -> 仍在跟随
    await startShortStream("V3d 空白处 Ctrl+下");
    await blurToBody();
    await page.keyboard.press("Control+ArrowDown");
    await finishAndExpectFollowing();

    // V3e：焦点在页面空白处按 PageDown、按空格 -> 各自退出跟随
    for (const key of ["PageDown", " "] as const) {
      await startShortStream("V3e 空白处按键 " + (key === " " ? "Space" : key));
      await blurToBody();
      await page.keyboard.press(key);
      await waitScrollSettled(page);
      const afterKey = await scrollMetrics(page);
      await finishAndExpectStopped(afterKey.scrollTop, afterKey.maxScroll);
    }
  });
});

for (const [label, device] of [["390", mobile], ["1280", desktop]] as const) {
  test.describe("V6 底边渐隐边界 " + label, () => {
    test.use({ ...device, colorScheme: "light" });

    test("V6 剩余高度 41 有渐隐、40 无渐隐，且最后卡片底部按钮在可视范围之下时有渐隐", async ({ page }) => {
      await open(page);
      const main = page.getByRole("main");

      // 1. 长回复从首屏慢慢往下滚：下方剩余高度 41 时有 has-more，40 时没有
      await streamAsk(page, "测试渐隐边界", longParagraphs("纯中文行保证整像素高度", 36), 4);
      await expectOffsetNear(page, bubbles(page).last(), 16);
      await expect(main).toHaveClass(/\bhas-more\b/);

      const scrollToGap = async (targetGap: number) => {
        const result = await main.evaluate((el, g) => {
          const max = el.scrollHeight - el.clientHeight;
          el.scrollTop = max - g;
          const endRect = el.querySelector(".conversation-end")!.getBoundingClientRect();
          const mainRect = el.getBoundingClientRect();
          return {
            gap: max - el.scrollTop,
            endOffset: endRect.bottom - mainRect.bottom,
          };
        }, targetGap);
        await waitFrames(page);
        return result;
      };

      for (const g of [120, 80, 50, 41]) {
        const r = await scrollToGap(g);
        expect(Math.abs(r.gap - g)).toBeLessThanOrEqual(1);
        expect(Math.abs(r.endOffset - g)).toBeLessThanOrEqual(1);
        await expect(main, `剩余高度 ${g} 应有 has-more`).toHaveClass(/\bhas-more\b/);
      }

      const at40 = await scrollToGap(40);
      expect(Math.abs(at40.gap - 40)).toBeLessThanOrEqual(1);
      expect(Math.abs(at40.endOffset - 40)).toBeLessThanOrEqual(1);
      await expect(main, "剩余高度 40 不应有 has-more").not.toHaveClass(/\bhas-more\b/);

      const at20 = await scrollToGap(20);
      expect(Math.abs(at20.gap - 20)).toBeLessThanOrEqual(1);
      await expect(main).not.toHaveClass(/\bhas-more\b/);

      // 2. 最后一张卡片底部的「讲一下用法」按钮在可视范围之下时有 has-more
      await btn(page, "新对话").click();
      await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
      const longPureKorean = Array.from(
        { length: 22 },
        () => "오늘 날씨가 정말 좋아서 공원에 산책하러 갔어요.",
      ).join("\n");
      await streamAsk(page, "请把这段话全部翻译成韩语", longPureKorean, 4);
      const explainBtn = btn(page, "讲一下用法");
      await expect(explainBtn).toBeVisible();

      const btnPos = await explainBtn.evaluate(el => {
        const mainRect = document.querySelector("main")!.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        return { btnTop: rect.top, btnBottom: rect.bottom, mainBottom: mainRect.bottom };
      });
      expect(btnPos.btnTop).toBeGreaterThan(btnPos.mainBottom);
      await expect(main).toHaveClass(/\bhas-more\b/);

      // 滚动到按钮刚好落在可视范围之下时仍有 has-more
      await main.evaluate(el => {
        const button = el.querySelector("button.explain")!;
        const delta = button.getBoundingClientRect().top - el.getBoundingClientRect().bottom - 2;
        el.scrollTop += delta;
      });
      await waitFrames(page);
      const justBelow = await explainBtn.evaluate(el => ({
        btnTop: el.getBoundingClientRect().top,
        mainBottom: document.querySelector("main")!.getBoundingClientRect().bottom,
      }));
      expect(justBelow.btnTop).toBeGreaterThanOrEqual(justBelow.mainBottom);
      await expect(main).toHaveClass(/\bhas-more\b/);

      // 滚到底露出按钮后去掉 has-more
      await main.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await waitFrames(page);
      await expectFullyVisibleInMain(page, explainBtn);
      await expect(main).not.toHaveClass(/\bhas-more\b/);
    });
  });
}

test.describe("V6 手机首屏文字露出无渐隐 390", () => {
  test.use({ ...mobile, colorScheme: "light" });

  test("V6 实战翻译后讲一下用法（第 12 步原文）首屏文字全露出、下方剩不到 40 像素时无 has-more", async ({ page }) => {
    await open(page);
    const main = page.getByRole("main");

    await streamAsk(page, "这个软件好好玩", "이 앱 정말 재밌어요.", 3);
    await btn(page, "讲一下用法").click();
    await streamReply(page, reportStep12Explain, 4);
    await waitFrames(page);

    const lastLine = lastReply(page).locator(".reply-text").last();
    await expect(lastLine).toContainText("不能用 재밌다 表达。");
    await expectFullyVisibleInMain(page, lastLine);

    const metrics = await scrollMetrics(page);
    expect(metrics.gap).toBeGreaterThan(0);
    expect(metrics.gap).toBeLessThan(40);
    await expect(main).not.toHaveClass(/\bhas-more\b/);
  });
});

for (const [label, device] of [["390", mobile], ["1280", desktop]] as const) {
  test.describe("V7 露出上一张卡片底边 " + label, () => {
    test.use(device);

    test("V7 长韩语长点评后点接着用韩语聊，开场卡片距顶 28 同时上一张点评卡片底边露出 10 到 14 像素", async ({ page }) => {
      await open(page);
      await streamAsk(page, longKoreanInput, longCritiqueReply, 4);
      await btn(page, "接着用韩语聊").click();
      await streamReply(page, longChatOpeningReply, 4);
      await waitFrames(page);

      await expectOffsetNear(page, lastReply(page), 28);
      const peek = await page.evaluate(() => {
        const mainRect = document.querySelector("main")!.getBoundingClientRect();
        const prevCard = document.querySelectorAll(".reply")[0]!.getBoundingClientRect();
        const currCard = document.querySelectorAll(".reply")[1]!.getBoundingClientRect();
        return {
          prevTop: prevCard.top,
          prevBottom: prevCard.bottom,
          mainTop: mainRect.top,
          exposed: prevCard.bottom - mainRect.top,
          currOffset: currCard.top - mainRect.top,
        };
      });
      expect(peek.prevTop).toBeLessThan(peek.mainTop);
      expect(Math.abs(peek.currOffset - 28)).toBeLessThanOrEqual(2);
      expect(peek.exposed).toBeGreaterThanOrEqual(10);
      expect(peek.exposed).toBeLessThanOrEqual(14);
    });
  });
}
