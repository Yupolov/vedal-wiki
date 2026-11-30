// 维代尔百科 · 在线版解码与门禁
// 容器格式：GAZ1 | salt(16) | iv(12) | iterations(uint32 BE) | AES-GCM 密文
(function () {
  var PASS_KEY = "gaz-pass";
  var BIN = "data/library.bin";

  function parseContainer(buf) {
    var u8 = new Uint8Array(buf);
    if (u8.length < 40) throw new Error("数据文件不完整");
    var magic = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
    if (magic !== "GAZ1") throw new Error("数据文件格式不对");
    return {
      salt: u8.slice(4, 20),
      iv: u8.slice(20, 32),
      it: new DataView(u8.buffer, u8.byteOffset).getUint32(32, false),
      ct: u8.slice(36)
    };
  }

  function deriveKey(pass, salt, it) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"])
      .then(function (k) {
        return crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: salt, iterations: it, hash: "SHA-256" },
          k, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      });
  }

  function unlock(pass) {
    if (!window.crypto || !crypto.subtle) {
      return Promise.reject(new Error("浏览器不支持加密接口，请用 Chrome / Edge 打开"));
    }
    return fetch(BIN, { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("取不到数据文件");
        return r.arrayBuffer();
      })
      .then(parseContainer)
      .then(function (c) {
        return deriveKey(pass, c.salt, c.it).then(function (key) {
          return crypto.subtle.decrypt({ name: "AES-GCM", iv: c.iv }, key, c.ct);
        });
      })
      .then(function (plain) {
        return JSON.parse(new TextDecoder("utf-8").decode(plain));
      });
  }

  window.GAZ = {
    unlock: unlock,
    getPass: function () {
      try { return sessionStorage.getItem(PASS_KEY) || ""; } catch (e) { return ""; }
    },
    setPass: function (p) {
      try { sessionStorage.setItem(PASS_KEY, p); } catch (e) {}
    },
    clear: function () {
      try { sessionStorage.removeItem(PASS_KEY); } catch (e) {}
    },
    open: function () {
      var p = this.getPass();
      if (!p) return Promise.reject(new Error("尚未输入密码"));
      return unlock(p).then(function (lib) {
        window.__LIB__ = lib;
        return lib;
      });
    }
  };
})();
