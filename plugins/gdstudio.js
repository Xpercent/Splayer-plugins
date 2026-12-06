/**
 * @name        网易云解锁
 * @id          xpercent.splayer-unblock-music
 * @version     1.0.0
 * @description 解锁网易云歌曲
 * @author      Xpercent
 * @type        source
 * @apiLevel    1
 * @grant       network
 * @homepage    https://github.com/Xpercent/Splayer-plugins
 * @changelog   增加插件信息展示与 GD 接口地址配置
 */

/* eslint-disable no-undef */

/* 
###########################

当前音源API已更新，需要身份验证，暂时不可用！

############################
*/

const GD_API = "https://music-api.gdstudio.xyz/api.php";

splayer.register({
  sources: {
    wy: {
      name: "网易云解锁",
      actions: ["musicUrl"],
      qualities: ["lq", "hq", "lossless", "hi-res"],
    },
  },
  settings: [
    {
      key: "apiUrl",
      type: "text",
      label: "GD 接口地址",
      description: "默认使用 music-api.gdstudio.xyz",
      placeholder: GD_API,
      default: GD_API,
    },
  ],
});

splayer.on("musicUrl", async (req) => {
  if (req.source !== "wy") throw new Error("unsupported source");
  const id = req.musicInfo?.songmid || req.musicInfo?.songId || req.musicInfo?.id;
  if (!id) throw new Error("missing Netease song id");

  const apiUrl = String(splayer.getSetting("apiUrl") || GD_API).replace(/\/$/, "");
  const url = `${apiUrl}?types=url&id=${encodeURIComponent(id)}`;
  const response = await splayer.request(url, {
    method: "GET",
    responseType: "json",
    timeout: 15000,
  });
  const result = response.body;
  if (response.status !== 200 || !result?.url) {
    throw new Error(`unblock service failed: ${result?.code || response.status}`);
  }
  return { url: result.url, quality: req.quality };
});
