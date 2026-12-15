import { devices, expect, test, type Page } from "@playwright/test";
import {
  answerSearch, ask, btn, desktop, fail, field, lastReply, login, mobile, modeBar, open, push,
  radio, reply, search, send, speechEvent, startChat,
} from "./app";
import { key, start } from "./stream";

const breakfast = "我早上好饿呀，我想吃两个水煮蛋";
const translation = "아침부터 너무 배고파요. 삶은 계란 두 개 먹고 싶어요.";
const correction = [
  "要改一下：",
  "배고파요. 삶은 계란 두 개 먹고 싶어요.",
  "意思：我饿了，想吃两个水煮蛋。",
  "数量后面要带量词，“两个”是 두 개，不能只写 두。",
].join("\n");
const moreChat = [
  ["네, 매운 음식 좋아해요.", "저도 매운 걸 좋아해요! 김치찌개는 집에서 자주 끓여 먹어요?\n<zh>我也喜欢吃辣的！你常在家煮泡菜汤吗？</zh>"],
  ["가끔 만들어요. 오늘은 밖에서 먹을 거예요.", "오늘은 외식하는 날이네요. 누구랑 같이 가요?\n<zh>今天要出去吃呀。和谁一起去呢？</zh>"],
  ["친구랑 같이 가요.", "좋겠어요! 식사하고 나서 커피도 한잔할 거예요?\n<zh>真不错！吃完饭还会喝杯咖啡吗？</zh>"],
  ["네, 근처에 새로 생긴 카페에 가 보려고요.", "새 카페라니 궁금하네요! 평소에는 어떤 커피를 마셔요?\n<zh>新开的咖啡馆，真让人好奇！平时你喝什么咖啡？</zh>"],
] as const;
const askCompareReply = [
  "정신 偏“神智、精力”，신경 偏“神经、在意”，平时用法差别很大。",
  "",
  "정신（汉字：精神）",
  "核心意思：清醒的状态、精力、专心的程度。",
  "常见搭配：정신 차리다（打起精神）、정신이 없다（忙得晕头转向）。",
  "",
  "신경（汉字：神经）",
  "核心意思：身体的神经，也指心里在意、操心。",
  "常见搭配：신경 쓰다（在意、上心）。",
  "",
  "요즘 너무 바빠서 정신이 없어요.",
  "最近太忙了，忙得晕头转向。",
  "",
  "그런 말은 신경 쓰지 마세요.",
  "那种话别放在心上。",
].join("\n");
const askSentencesReply = [
  "不是一个意思，第二句平时基本不这么说。",
  "",
  "요즘 어떻게 지내요?",
  "意思：最近过得怎么样？",
  "自然程度：很自然，是最常见的寒暄，有 어떻게（怎么样）才问得出近况。",
  "",
  "요즘 지내요?",
  "意思：字面是“最近过着吗？”，缺了问“怎么样”的词。",
  "自然程度：不自然，韩国人不会这样单用。",
  "",
  "想说得更短，可以用这句：",
  "요즘 잘 지내요?",
  "最近过得好吗？",
].join("\n");
const askHowtoReply = [
  "이 앱 너무 재밌어요.",
  "",
  "재밌어요 是 재미있어요 的口语缩略，语气轻松。너무 原意是“太”，口语里常用来表示“非常”。",
  "",
  "앱：应用、软件（来自英文 app）。",
  "너무：非常、太。",
  "재밌어요：好玩、有趣（原形 재미있다）。",
  "",
  "对朋友可以说：",
  "이 앱 진짜 재밌어.",
].join("\n");
const explainDoneReply = [
  "这句把 재미있어요 缩成了口语里更常用的 재밌어요，语气轻松自然。",
  "",
  "앱：应用、软件（来自英文 app，日常几乎都说这个）。",
  "너무：非常、好……（原意是“太”，口语里夸东西很常用）。",
  "재밌어요：好玩、有趣，原形是 재미있다。",
].join("\n");
const askDailyReply = [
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
const askGrammarCompareReply = [
  "먹고 있어요 强调“此刻正在吃”，먹어요 是一般的“吃”，可以指习惯、将来，也能指现在。",
  "",
  "먹고 있어요",
  "意思：正在吃，动作正在进行，相当于“在吃”“正吃着”。",
  "什么时候用：强调说话这一刻或某段时间里动作在持续，比如别人问你在干嘛时。",
  "",
  "먹어요",
  "意思：吃，最基本的现在时，不特别强调进行。",
  "什么时候用：说习惯、事实、计划都用它。口语里也常直接表示“正在吃”，语境清楚时不一定要用 고 있다。",
  "",
  "지금 밥 먹고 있어요.",
  "我现在正在吃饭。",
  "",
  "저는 아침에 빵을 먹어요.",
  "我早上吃面包。",
].join("\n");
const practiceAlternativesReply = [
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
].join("\n");
const explainNoSpaceReply = [
  "재밌어요是재미있다（有趣）的口语缩略形式재밌다，加上해요体的어요，表示“好玩、有意思”。정말放在形容词前面加强语气，相当于“真的、太”。",
  "",
  "이：这",
  "앱：应用软件（app，日常说“软件”多用这个词）",
  "정말：真的、非常（口语也常说진짜）",
  "재밌다：有趣、好玩（재미있다的缩略）",
  "",
  "注意재밌다只用来说东西有意思、好玩。人觉得开心要说즐겁다，不能用재밌다表达。",
].join("\n");
const checkBlankLinesReply = [
  "说得对。",
  "",
  "오늘 날씨가 좋아.",
  "",
  "意思：今天天气很好。（这是半语，对朋友说用）",
].join("\n");
const longKoreanQuestion = [
  "오늘 아침에 일찍 일어나서 공원에 산책하러 갔어요.",
  "날씨가 생각보다 시원해서 기분이 정말 좋았어요.",
  "집에 돌아와서 삶은 계란 두 먹고 커피도 한 잔 마셨어요.",
  "점심에는 친구랑 만나서 김치찌개를 먹으려고 해요.",
].join("\n");
const longCheckCritiqueReply = [
  "要改一下：",
  "오늘 아침에 일찍 일어나서 공원에 산책하러 갔어요. 집에 돌아와서 삶은 계란 두 개 먹고 커피도 한 잔 마셨어요.",
  "意思：今天早上早起去公园散步了，回家吃了两个水煮蛋，也喝了一杯咖啡。",
  "整体很自然，只有一处要补量词：“两个”要说 두 개，不能省掉 개。",
  "",
  "산책하러 갔어요：去散步了，-러 가다 表示去做某件事的目的。",
  "생각보다 시원해서：比想象中凉爽，所以……，-아서/어서 连接原因和结果。",
  "기분이 정말 좋았어요：心情真的很好，描述已经发生的感受用过去时。",
  "삶은 계란 두 개：两个水煮蛋，固有数词 둘 接量词 개 时变成 두。",
  "커피도 한 잔 마셨어요：也喝了一杯咖啡，杯的量词是 잔，하나 接量词变成 한。",
  "친구랑 만나서：和朋友见面，口语里用 -랑 比 -와/과 更常见、更亲切。",
  "먹으려고 해요：打算吃，-으려고 하다 用来表达自己的计划或打算。",
  "오늘 아침에：今天早上，时间词后面加 에 表示具体时间点。",
  "일찍 일어나서：早早起床后，-아서/어서 也可以表示前后相继的动作。",
  "집에 돌아와서：回到家以后，돌아오다 的原形是“回来”。",
  "김치찌개를：泡菜汤作宾语，带宾格助词 를，口语里有时也可省略。",
  "如果对很熟的朋友说，可以把句尾都换成半语，比如 산책하러 갔어、먹으려고 해。",
  "如果写日记或向长辈汇报，也可以用更正式的 -습니다 体，例如 갔습니다、마셨습니다。",
  "另外，“去公园”说 공원에 가다 或 공원으로 가다 都可以，日常用 에 更自然。",
  "“比想象中……”除了 생각보다，口语里也常说 예상보다，稍微偏书面一点。",
  "“喝咖啡”除了 마셨어요，在更礼貌的语境里还可以用 드셨어요 问别人。",
  "这段话里几句的衔接很流畅，时间顺序清楚，读起来已经很像韩国人的日常分享了。",
].join("\n");
const longChatStartReply = [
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
  "<zh>一大早就去公园散步了，真勤快呀！最近早上的空气凉爽，散完步吃水煮蛋配咖啡也很顶饱，午饭还约了朋友吃泡菜汤，真不错！</zh>",
].join("\n");

for (const [device, settings] of [["mobile", mobile], ["desktop", desktop]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(device + " " + colorScheme, () => {
      test.use({ ...settings, colorScheme });
      const shot = async (page: Page, state: string) => {
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await page.screenshot({
          path: "test-results/screens/" + [state, device, colorScheme].join("-") + ".png",
          fullPage: false, scale: "device", animations: "disabled", caret: "hide",
        });
      };
      const shotEnd = async (page: Page, state: string) => {
        const main = page.getByRole("main");
        await page.evaluate(() => document.fonts.ready.then(() => true));
        const moved = await main.evaluate(el => {
          const max = el.scrollHeight - el.clientHeight;
          if (max <= 1 || max - el.scrollTop <= 1) return false;
          el.scrollTop = el.scrollHeight;
          return true;
        });
        if (!moved) return;
        await expect.poll(() => main.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThanOrEqual(1);
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        await shot(page, state + "-end");
      };
      test("截图 01–17 密钥、问答、对话、进度和错误状态", async ({ page }) => {
        test.setTimeout(60000);
        const reset = async () => {
          await btn(page, "新对话").click();
          await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
        };
        await open(page, { keyPage: true });
        await shot(page, "01-key-page");
        await login(page);
        await shot(page, "02-empty");
        await ask(page, breakfast, translation);
        const readAloud = btn(page, "朗读：" + translation);
        await expect(readAloud).toBeVisible();
        await shot(page, "03-translate");
        await readAloud.click();
        await speechEvent(page, "start");
        await expect(readAloud).toHaveAttribute("aria-pressed", "true");
        await shot(page, "07-speaking");
        await speechEvent(page, "end");
        await ask(page, "这个“两个”是什么意思呀？", [
          "두 개 就是“两个”：두 是数个数时用的“二”，개 是量词“个”。",
          "数东西用固有数词 하나、둘、셋，后面接量词时变成 한、두、세。",
        ].join("\n"));
        await shot(page, "04-followup");
        await reset();
        await ask(page, "배고파요. 삶은 계란 두 먹고 싶어요.", correction);
        await expect(btn(page, "接着用韩语聊")).toBeVisible();
        await shot(page, "05-check");
        await btn(page, "接着用韩语聊").click();
        await reply(page, "삶은 계란 두 개면 든든하겠네요! 오늘 점심에는 뭐 먹을 거예요?\n<zh>两个水煮蛋应该挺顶饱的！今天中午打算吃什么？</zh>");
        await ask(page, "김치찌개 먹어 싶어요", [
          "更自然的说法：김치찌개 먹고 싶어요.",
          "김치찌개 맛있죠! 매운 음식 잘 먹어요?",
          "<zh>泡菜汤很好吃吧！你能吃辣吗？</zh>",
        ].join("\n"));
        await btn(page, "查看中文").last().click();
        await expect(page.getByText("泡菜汤很好吃吧！你能吃辣吗？")).toBeVisible();
        const main = page.getByRole("main");
        await main.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await shot(page, "06-chat");
        for (const [question, answer] of moreChat) await ask(page, question, answer);
        await expect.poll(() => main.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
        await expect.poll(() => main.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThanOrEqual(1);
        await shot(page, "16-long");
        await reset();
        await send(page, breakfast);
        await push(page, start);
        await expect(page.getByText("正在想…")).toBeVisible();
        await shot(page, "08-thinking");
        await reset();
        await send(page, "最近韩国年轻人说的“갓생”是什么意思");
        await search(page);
        await shot(page, "09-searching");
        await answerSearch(page, "갓생 是 갓（God）和 인생（人生）合起来的新词，指自律、高效、过得很充实的生活，常说 갓생 살다。");
        await btn(page, "参考了 2 个网页").click();
        await expect(page.getByRole("link")).toHaveCount(2);
        await shot(page, "10-sources");
        await reset();
        for (const [status, state, message] of [
          [401, "11-error-auth", "密钥没通过验证"],
          ["network", "12-error-network", "网络连不上"],
        ] as const) {
          await fail(page, status);
          await send(page, breakfast);
          await expect(page.getByRole("alert")).toContainText(message);
          await shot(page, state);
          await reset();
        }
        await fail(page);
        await ask(page, breakfast, translation);
        await readAloud.click();
        await speechEvent(page, "error");
        await expect(page.getByRole("alert")).toContainText("没能读出来");
        await shot(page, "13-speech-alert");
        await btn(page, "关闭提示").click();
        await btn(page, "密钥").click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await shot(page, "14-key-dialog");
        await btn(page, "清除这台设备上的密钥").click();
        await expect(btn(page, "确认清除")).toBeVisible();
        await shot(page, "15-key-dialog-confirm");
        await btn(page, "关闭").click();
        await field(page).fill([
          "我想约朋友周末一起吃饭。", "如果他有空的话，", "我们可以先去公园散步，",
          "然后去附近吃泡菜汤。", "吃完再一起喝杯咖啡。", "用韩语怎么说比较自然？",
        ].join("\n"));
        await field(page).evaluate(el => { el.scrollTop = el.scrollHeight; });
        await shot(page, "17-multiline");
      });

      if (device === "mobile") {
        test.describe("iPhone Safari", () => {
          test.use({ userAgent: devices["iPhone 13"]!.userAgent });
          test("截图 23 密钥页安装提示", async ({ page }) => {
            await open(page, { keyPage: true });
            await expect(page.getByText("想当 App 用：先点浏览器的“分享”，选“添加到主屏幕”，从主屏幕打开后再填密钥。", { exact: true })).toBeVisible();
            await shot(page, "23-install-hint");
          });
        });

        test.describe("横屏", () => {
          test.use({ viewport: { width: 844, height: 360 } });
          test("截图 18 和 22 矮视口对话聚焦和失焦", async ({ page }) => {
            await open(page);
            await startChat(page);
            await field(page).fill("네, 잘 지내요!\n오늘은 뭐 했어요?");
            await expect(field(page)).toBeFocused();
            await expect(page.locator(".topbar")).toBeHidden();
            await expect(btn(page, "退出对话")).toBeVisible();
            await shot(page, "18-short");
            await field(page).blur();
            await expect(field(page)).not.toBeFocused();
            await expect(page.locator(".topbar")).toBeVisible();
            await shot(page, "22-short-blur");
          });
        });

        test.describe("窄屏", () => {
          test.use({ viewport: { width: 340, height: 740 } });
          test("截图 31 窄屏对话状态栏", async ({ page }) => {
            await open(page);
            await startChat(page);
            await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
            await expect(page.locator(".chat-status > span")).toBeHidden();
            await expect(btn(page, "退出对话")).toBeVisible();
            await shot(page, "31-chat-narrow");
          });
        });
      }

      test("截图 19 旧错误和成功翻译", async ({ page }) => {
        await open(page);
        await fail(page, "network");
        await send(page, "明天见");
        const alert = page.getByRole("alert");
        await expect(alert).toContainText("网络连不上");
        await fail(page);
        await ask(page, breakfast, translation);
        await expect(btn(page, "朗读：" + translation)).toBeVisible();
        await expect(alert).toContainText("网络连不上");
        await expect(alert.locator("button")).toHaveCount(0);
        await shot(page, "19-old-error");
      });

      test("截图 20 行内标点和整行时间", async ({ page }) => {
        await open(page);
        await ask(page, "韩语怎么数东西？", [
          "数东西用固有数词 하나、둘、셋，后面接量词时变成 한、두、세。",
          "오후 3:30에 만나요.",
        ].join("\n"));
        await expect(btn(page, "朗读：오후 3:30에 만나요.")).toBeVisible();
        await shot(page, "20-punct");
      });

      test("截图 21 密钥已填写并遮蔽，开始使用可用", async ({ page }) => {
        await open(page, { keyPage: true });
        const input = page.getByPlaceholder("粘贴 Claude 密钥");
        await input.fill(key);
        await expect(input).toHaveValue(key);
        await expect(input).toHaveAttribute("type", "password");
        await expect(btn(page, "开始使用")).toBeEnabled();
        await shot(page, "21-key-filled");
      });

      test("截图 24–30 答疑、讲解和对话挂起状态", async ({ page }) => {
        test.setTimeout(60000);
        await open(page);
        await radio(page, "答疑").click();
        await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
        await expect(page.getByText("想弄懂什么，直接问我")).toBeVisible();
        await shot(page, "24-ask-empty");

        await ask(page, "정신和신경是类似的意思吗", askCompareReply);
        await expect(btn(page, "朗读：그런 말은 신경 쓰지 마세요.")).toBeVisible();
        await shot(page, "25-ask-compare");
        await shotEnd(page, "25-ask-compare");

        await btn(page, "新对话").click();
        await expect(page.getByText("想弄懂什么，直接问我")).toBeVisible();
        await ask(page, "요즘 어떻게 지내요? 하고 요즘 지내요? 是一个意思吗", askSentencesReply);
        await expect(btn(page, "朗读：요즘 잘 지내요?")).toBeVisible();
        await shot(page, "26-ask-sentences");
        await shotEnd(page, "26-ask-sentences");

        await btn(page, "新对话").click();
        await expect(page.getByText("想弄懂什么，直接问我")).toBeVisible();
        await ask(page, "这个软件好好玩 怎么说", askHowtoReply);
        await expect(btn(page, "朗读：이 앱 진짜 재밌어.")).toBeVisible();
        await shot(page, "27-ask-howto");
        await shotEnd(page, "27-ask-howto");

        await btn(page, "新对话").click();
        await radio(page, "实战").click();
        await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
        await ask(page, "这个软件好好玩", "이 앱 너무 재밌어요.");
        const explain = btn(page, "讲一下用法");
        await expect(explain).toBeVisible();
        await shot(page, "28-explain-button");

        await explain.click();
        await reply(page, explainDoneReply);
        await expect(explain).toHaveCount(0);
        await expect(page.getByText("这句把")).toBeVisible();
        await shot(page, "29-explain-done");
        await shotEnd(page, "29-explain-done");

        await btn(page, "新对话").click();
        await ask(page, "배고파요. 삶은 계란 두 먹고 싶어요.", correction);
        await btn(page, "接着用韩语聊").click();
        await reply(page, "삶은 계란 두 개면 든든하겠네요! 오늘 점심에는 뭐 먹을 거예요?\n<zh>两个水煮蛋应该挺顶饱的！今天中午打算吃什么？</zh>");
        await ask(page, "김치찌개 먹어 싶어요", [
          "更自然的说法：김치찌개 먹고 싶어요.",
          "김치찌개 맛있죠! 매운 음식 잘 먹어요?",
          "<zh>泡菜汤很好吃吧！你能吃辣吗？</zh>",
        ].join("\n"));
        await radio(page, "答疑").click();
        await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
        await expect(radio(page, "实战，有进行中的韩语对话").locator(".chat-dot")).toBeVisible();
        await shot(page, "30-ask-paused");
      });

      test("截图 32–35 混合点评、多行主句与答疑对话朗读提示", async ({ page }) => {
        test.setTimeout(60000);
        await open(page);
        await ask(page, "오늘 날씨가 좋아 这句对吗", [
          "要改一下：",
          "오늘 날씨가 좋아요.",
          "意思：今天天气很好。",
          "加上句尾敬语，听起来更礼貌。",
        ].join("\n"));
        await expect(btn(page, "朗读：오늘 날씨가 좋아요.")).toHaveAttribute("data-kind", "block");
        await shot(page, "32-check-mixed");

        await btn(page, "新对话").click();
        await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
        await ask(page, "今天很冷。明天见。", "오늘은 추워요.\n내일 봐요.");
        await expect(btn(page, "朗读：오늘은 추워요.")).toHaveAttribute("data-kind", "block");
        await expect(btn(page, "朗读：내일 봐요.")).toHaveAttribute("data-kind", "block");
        await expect(btn(page, "讲一下用法")).toBeVisible();
        await shot(page, "33-translate-two");

        await btn(page, "新对话").click();
        await radio(page, "答疑").click();
        await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");
        await ask(page, "这个软件好好玩 怎么说", askHowtoReply);
        await btn(page, "朗读：이 앱 너무 재밌어요.").click();
        await speechEvent(page, "error");
        await expect(page.getByRole("alert")).toContainText("没能读出来");
        await shot(page, "34-ask-alert");
        await btn(page, "关闭提示").click();

        await btn(page, "新对话").click();
        await radio(page, "实战").click();
        await ask(page, "배고파요. 삶은 계란 두 먹고 싶어요.", correction);
        await btn(page, "接着用韩语聊").click();
        const chatReply = "삶은 계란 두 개면 든든하겠네요! 오늘 점심에는 뭐 먹을 거예요?";
        await reply(page, chatReply + "\n<zh>两个水煮蛋应该挺顶饱的！今天中午打算吃什么？</zh>");
        await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
        await btn(page, "朗读：" + chatReply).click();
        await speechEvent(page, "error");
        await expect(page.getByRole("alert")).toContainText("没能读出来");
        await shot(page, "35-chat-alert");
      });

      test("截图 36–40 答疑日常问句、语法比较、实战多说法、无空格讲解与空行点评", async ({ page }) => {
        test.setTimeout(60000);
        await open(page);
        await radio(page, "答疑").click();
        await expect(modeBar(page)).toHaveAttribute("data-mode", "ask");

        await ask(page, "你今天中午吃什么？", askDailyReply);
        await expect(btn(page, "朗读：오늘 점심 뭐 먹어요?")).toHaveAttribute("data-kind", "block");
        await expect(btn(page, "朗读：오늘 점심 뭐 드세요?")).toHaveAttribute("data-kind", "example");
        await shot(page, "36-ask-daily");
        await shotEnd(page, "36-ask-daily");

        await btn(page, "新对话").click();
        await expect(page.getByText("想弄懂什么，直接问我")).toBeVisible();
        await ask(page, "먹고 있어요 和 먹어요 有什么区别", askGrammarCompareReply);
        await expect(btn(page, "朗读：저는 아침에 빵을 먹어요.")).toHaveAttribute("data-kind", "example");
        await shot(page, "37-ask-grammar-compare");
        await shotEnd(page, "37-ask-grammar-compare");

        await btn(page, "新对话").click();
        await radio(page, "实战").click();
        await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
        await ask(page, "밥 먹었어요 还有别的说法吗", practiceAlternativesReply);
        await expect(btn(page, "朗读：식사하셨어요?")).toHaveAttribute("data-kind", "example");
        await expect(btn(page, "朗读：점심 드셨어요?")).toHaveAttribute("data-kind", "example");
        await shot(page, "38-practice-alternatives");

        await btn(page, "新对话").click();
        await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
        await ask(page, "这个软件好好玩", "이 앱 정말 재밌어요.");
        const explain = btn(page, "讲一下用法");
        await expect(explain).toBeVisible();
        await explain.click();
        await reply(page, explainNoSpaceReply);
        await expect(explain).toHaveCount(0);
        await expect(btn(page, "朗读：즐겁다")).toBeVisible();
        await shot(page, "39-explain-nospace");
        await shotEnd(page, "39-explain-nospace");

        await btn(page, "新对话").click();
        await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
        await ask(page, "오늘 날씨가 좋아 这句对吗", checkBlankLinesReply);
        await expect(btn(page, "朗读：오늘 날씨가 좋아.")).toHaveAttribute("data-kind", "block");
        await shot(page, "40-check-blank-lines");
      });

      test("截图 41 长韩语长点评后点接着用韩语聊开场卡片顶到上方", async ({ page }) => {
        await open(page);
        await ask(page, longKoreanQuestion, longCheckCritiqueReply);
        await expect(btn(page, "接着用韩语聊")).toBeVisible();
        await btn(page, "接着用韩语聊").click();
        await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
        await reply(page, longChatStartReply);
        await expect.poll(async () => {
          return lastReply(page).evaluate(el => {
            const main = document.querySelector("main")!;
            return Math.abs(el.getBoundingClientRect().top - main.getBoundingClientRect().top - 28);
          });
        }).toBeLessThanOrEqual(2);
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        await shot(page, "41-chat-start-long");
      });
    });
  }
}
