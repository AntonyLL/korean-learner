import { devices, expect, test, type Page } from "@playwright/test";
import {
  answerSearch, ask, btn, desktop, fail, field, login, mobile, open, push, reply,
  search, send, speechEvent, startChat,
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
    });
  }
}
