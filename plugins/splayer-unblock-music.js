/**
 * @name        网易云解锁
 * @id          xpercent.splayer-unblock-music
 * @version     1.1.1
 * @description 解锁网易云歌曲
 * @author      Xpercent
 * @type        source
 * @apiLevel    1
 * @grant       network
 * @homepage    https://github.com/Xpercent/Splayer-plugins
 * @changelog   1.1.1 补齐 sq（较高音质）档位映射；1.1.0 原 GD 接口已下线，改用 Meting 音源
 */

/* eslint-disable no-undef */

const DEFAULT_API = "https://api.qijieya.cn/meting/";

// SPlayer 的 quality -> 音源码率（lq 标准 / sq 较高 / hq 极高 / 740 无损 / 999 无损+）
const BR_BY_QUALITY = {
  lq: 128,
  sq: 192,
  hq: 320,
  lossless: 740,
  "hi-res": 999,
};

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
      key: "apiUrl",
      type: "text",
      label: "音源接口地址",
      description: "Meting 接口，默认 api.qijieya.cn（实测音质与 GD 一致）",
      placeholder: DEFAULT_API,
      default: DEFAULT_API,
    },
  ],
});

splayer.on("musicUrl", async (req) => {
  if (req.source !== "wy") throw new Error("unsupported source");

  const id = req.musicInfo?.songmid || req.musicInfo?.songId || req.musicInfo?.id;
  if (!id) throw new Error("missing Netease song id");

  const base = String(splayer.getSetting("apiUrl") || DEFAULT_API).replace(/\/+$/, "");
  const br = BR_BY_QUALITY[req.quality] || 320;
  const url = `${base}?type=url&id=${encodeURIComponent(id)}&br=${br}`;

  // 音源对取不到的歌会返回 200 + HTML 错误页，先探一次，避免播放器静默失败
  let probe = null;
  try {
    probe = await splayer.request(url, {
      method: "GET",
      headers: { Range: "bytes=0-1" },
      responseType: "text",
      timeout: 10000,
    });
  } catch (e) {
    probe = null;
  }

  if (probe) {
    const status = typeof probe.status === "number" ? probe.status : 0;
    if (status >= 400) {
      throw new Error(`unblock service failed: HTTP ${status}`);
    }

    // 底层不跟随跳转时探测结果就是 302，交给播放器自己跟
    const isRedirect = status >= 300 && status < 400;
    const body = probe.body == null ? "" : String(probe.body);
    const contentType = String(probe.headers?.["content-type"] || "");

    // 取不到的歌：200 + text/html + 空 body，不能当成功
    if (!isRedirect && (/text\/html/i.test(contentType) || body.trimStart().charAt(0) === "<")) {
      throw new Error("该歌曲在音源中无可用音频（多为独家版权）");
    }

    // 若底层已跟随 302，就直接用 CDN 直链，播放器少一跳
    const direct = probe.url || probe.finalUrl || probe.headers?.location;
    if (typeof direct === "string" && direct !== url && /^https?:\/\//.test(direct)) {
      return { url: direct, quality: req.quality };
    }
  }

  return { url, quality: req.quality };
});
