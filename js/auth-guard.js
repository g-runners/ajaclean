(function () {
  "use strict";

  var roleHomes = {
    pelanggan: "cust.html",
    pekerja: "kar.html",
    pemilik: "ow.html"
  };
  var pageRoles = {
    "cust.html": "pelanggan",
    "booking.html": "pelanggan",
    "lacak.html": "pelanggan",
    "riwayat.html": "pelanggan",
    "profil.html": "pelanggan",
    "promo.html": "pelanggan",
    "kar.html": "pekerja",
    "ow.html": "pemilik",
    "ad.html": "pemilik"
  };

  function showNotice(message) {
    var notice = document.getElementById("authGuardNotice");
    if (!notice) {
      notice = document.createElement("p");
      notice.id = "authGuardNotice";
      notice.setAttribute("role", "alert");
      notice.style.cssText = "margin:16px;padding:12px;color:#8a1f11;background:#fff0ed;border-radius:8px";
      document.body.insertBefore(notice, document.body.firstChild);
    }
    notice.textContent = message;
  }

  function loginUrl(message) {
    var url = new URL("login.html", window.location.href);
    if (message) url.searchParams.set("pesan", message);
    return url.toString();
  }

  async function signOutAndRedirect(message) {
    var result = await window.db.auth.signOut();
    if (result.error) {
      message += " Sesi belum berhasil ditutup: " + result.error.message;
    }
    window.location.replace(loginUrl(message));
  }

  async function getProfile(userId) {
    var result = await window.db
      .from("profiles")
      .select("peran, aktif")
      .eq("id", userId)
      .maybeSingle();

    if (result.error) {
      return { message: "Profil tidak dapat dibaca: " + result.error.message, logout: false };
    }
    if (!result.data) {
      return { message: "Profil akun tidak ditemukan. Silakan masuk kembali.", logout: true };
    }
    if (result.data.aktif !== true) {
      return { message: "Akun ini sedang dinonaktifkan. Silakan hubungi pemilik AjaClean.", logout: true };
    }
    if (!roleHomes[result.data.peran]) {
      return { message: "Peran akun tidak dikenali. Silakan hubungi pemilik AjaClean.", logout: true };
    }

    return { profile: result.data, home: roleHomes[result.data.peran] };
  }

  async function redirectForUser(userId) {
    var result = await getProfile(userId);
    if (!result.home) {
      if (result.logout) {
        var signOutResult = await window.db.auth.signOut();
        if (signOutResult.error) {
          result.message += " Sesi belum berhasil ditutup: " + signOutResult.error.message;
        }
      }
      showNotice(result.message);
      return;
    }
    window.location.replace(result.home);
  }

  async function requireRole(requiredRole) {
    var result = await window.db.auth.getSession();
    if (result.error) {
      window.location.replace(loginUrl("Sesi tidak dapat diperiksa: " + result.error.message));
      return;
    }
    if (!result.data.session) {
      window.location.replace(loginUrl());
      return;
    }

    var profile = await getProfile(result.data.session.user.id);
    if (!profile.home) {
      if (profile.logout) {
        await signOutAndRedirect(profile.message);
      } else {
        window.location.replace(loginUrl(profile.message));
      }
      return;
    }
    if (profile.profile.peran !== requiredRole) {
      window.location.replace(profile.home);
      return;
    }
    document.body.hidden = false;
  }

  async function signOut() {
    var result = await window.db.auth.signOut();
    if (result.error) {
      showNotice("Tidak dapat keluar: " + result.error.message);
      return;
    }
    window.location.replace("login.html");
  }

  document.querySelectorAll("[data-logout]").forEach(function (button) {
    button.addEventListener("click", signOut);
  });

  var filename = window.location.pathname.split("/").pop();
  var requiredRole = document.body.getAttribute("data-auth-role") || pageRoles[filename];
  if (requiredRole) requireRole(requiredRole);

  window.AjaCleanAuth = {
    redirectForUser: redirectForUser,
    requireRole: requireRole,
    signOut: signOut
  };
})();
