/**
 * @name        网易云解锁
 * @id          xpercent.splayer-unblock-music
 * @version     1.2.0
 * @description 解锁网易云歌曲
 * @author      Xpercent
 * @type        source
 * @apiLevel    1
 * @grant       network
 * @homepage    https://github.com/Xpercent/Splayer-plugins
 * @changelog   1.2.0 新增音质选择设置，目标音质取不到时逐级降级；1.1.1 补齐 sq 档；1.1.0 改用 Meting 音源
 */

/* eslint-disable no-undef */

const DEFAULT_API = "https://api.qijieya.cn/meting/";

// 由高到低，降级时按这个顺序往下走
const QUALITY_ORDER = ["hi-res", "lossless", "hq", "sq", "lq"];

// SPlayer 的 quality -> 音源码率（lq 标准 / sq 较高 / hq 极高 / 无损 / Hi-Res）
const BR_BY_QUALITY = {
  lq: 128,
  sq: 192,
  hq: 320,
  lossless: 740,
  "hi-res": 999,
};

const QUALITY_OPTIONS = [
  { value: "auto", label: "自动（跟随播放器）" },
  { value: "hi-res", label: "Hi-Res（999k）" },
  { value: "lossless", label: "无损（740k）" },
  { value: "hq", label: "极高（320k）" },
  { value: "sq", label: "较高（192k）" },
  { value: "lq", label: "标准（128k）" },
];

splayer.register({
  sources: {
    wy: {
      name: "网易云解锁",
      actions: ["musicUrl"],
      qualities: ["lq", "sq", "hq", "lossless", "hi-res"],
    },
  },
  settings: [
    {
      key: "quality",
      type: "select",
      label: "音质",
      description: "自动＝跟随播放器右上角档位；指定后若音源没有该档位，会逐级降到能给的最高档",
      default: "auto",
      options: QUALITY_OPTIONS,
    },
    {
      key: "apiUrl",
      type: "text",
      label: "音源接口地址",
      description: "Meting 接口，默认 api.qijieya.cn（实测音质与 GD 一致）",
      placeholder: DEFAULT_API,
      default: DEFAULT_API,
    },
  ],
});

/** 拼出某个码率的音源地址 */
const buildUrl = (base, id, br) => `${base}?type=url&id=${encodeURIComponent(id)}&br=${br}`;

/**
 * 探一下这个地址到底有没有音频
 * @returns {{unknown:true}} 客户端不支持探测；{ok:true,direct?} 可用；{ok:false,reason} 不可用
 */
async function checkAudio(url) {
  let res = null;
  try {
    res = await splayer.request(url, {
      method: "GET",
      headers: { Range: "bytes=0-1" },
      responseType: "text",
      timeout: 6000,
    });
  } catch (e) {
    return { unknown: true };
  }

  const status = typeof res.status === "number" ? res.status : 0;
  if (status >= 400) return { ok: false, reason: `HTTP ${status}` };

  // 底层不跟随跳转时探测结果就是 302，交给播放器自己跟
  const isRedirect = status >= 300 && status < 400;
  const body = res.body == null ? "" : String(res.body);
  const contentType = String(res.headers?.["content-type"] || "");

  // 取不到的歌：200 + text/html + 空 body，不能当成功
  if (!isRedirect && (/text\/html/i.test(contentType) || body.trimStart().charAt(0) === "<")) {
    return { ok: false, reason: "no-audio" };
  }

  // 若底层已跟随 302，就直接用 CDN 直链，播放器少一跳
  const direct = res.url || res.finalUrl || res.headers?.location;
  if (typeof direct === "string" && direct !== url && /^https?:\/\//.test(direct)) {
    return { ok: true, direct };
  }
  return { ok: true };
}

splayer.on("musicUrl", async (req) => {
  if (req.source !== "wy") throw new Error("unsupported source");

  const id = req.musicInfo?.songmid || req.musicInfo?.songId || req.musicInfo?.id;
  if (!id) throw new Error("missing Netease song id");

  const base = String(splayer.getSetting("apiUrl") || DEFAULT_API).replace(/\/+$/, "");

  // 设置选「自动」就跟随播放器档位，否则以设置为准
  const chosen = String(splayer.getSetting("quality") || "auto");
  const wanted = QUALITY_ORDER.includes(chosen)
    ? chosen
    : QUALITY_ORDER.includes(req.quality)
      ? req.quality
      : "hq";

  // 从目标档位开始，逐级向下都是候选
  const ladder = QUALITY_ORDER.slice(QUALITY_ORDER.indexOf(wanted));
  const deadline = Date.now() + 15000;
  let lastReason = null;

  for (let i = 0; i < ladder.length; i += 1) {
    const quality = ladder[i];
    const url = buildUrl(base, id, BR_BY_QUALITY[quality]);

    // 已经探太久（SPlayer 给 musicUrl 的总超时是 20s），别把播放器拖死
    if (Date.now() > deadline) return { url, quality };

    const check = await checkAudio(url);
    if (check.unknown) return { url, quality }; // 探测不了就按目标档位直接交给播放器
    if (check.ok) return { url: check.direct || url, quality };

    lastReason = check.reason;
    // 音源/网络本身出错，降级没意义，直接报错
    if (check.reason !== "no-audio") break;
  }

  if (lastReason === "no-audio") {
    throw new Error("该歌曲在音源中无可用音频（多为独家版权）");
  }
  throw new Error(`unblock service failed: ${lastReason || "unknown"}`);
});
