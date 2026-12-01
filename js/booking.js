(function () {
  "use strict";

  var catalog = document.getElementById("serviceCatalog");
  var form = document.getElementById("bookingForm");
  var services = [];
  var serviceSelect = document.getElementById("serviceId");
  var shoeCount = document.getElementById("shoeCount");
  var deliveryMethod = document.getElementById("deliveryMethod");
  var addressField = document.getElementById("pickupAddressField");
  var addressInput = document.getElementById("pickupAddress");
  var estimateOutput = document.getElementById("serviceEstimate");
  var totalOutput = document.getElementById("orderTotal");
  var message = document.getElementById("bookingMessage");
  var submitButton = document.getElementById("submitBooking");
  var successDialog = document.getElementById("bookingSuccessDialog");
  var successMessage = document.getElementById("bookingSuccessMessage");
  var closeSuccessButton = document.getElementById("closeBookingSuccess");

  function formatCurrency(amount) {
    return "Rp" + Number(amount).toLocaleString("id-ID");
  }

  function formatDuration(minutes) {
    var days = Math.floor(minutes / 1440);
    var hours = Math.floor((minutes % 1440) / 60);
    var remainingMinutes = minutes % 60;
    var parts = [];

    if (days) parts.push(days + " hari");
    if (hours) parts.push(hours + " jam");
    if (remainingMinutes || !parts.length) parts.push(remainingMinutes + " menit");
    return parts.join(" ");
  }

  function createTextElement(tagName, className, text) {
    var element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function setCatalogMessage(text) {
    if (catalog) {
      catalog.replaceChildren(createTextElement("p", "service-catalog-message", text));
    }
  }

  function renderCatalog() {
    if (!catalog) return;

    var isHomeCatalog = catalog.getAttribute("data-service-catalog") === "home";
    catalog.replaceChildren();

    services.forEach(function (service) {
      var column = isHomeCatalog ? document.createElement("div") : null;
      var card = document.createElement(isHomeCatalog ? "div" : "article");
      card.className = isHomeCatalog ? "box" : "service-card";
      if (column) {
        column.className = "col-4 col-12-medium";
        column.appendChild(card);
      }

      if (!isHomeCatalog) {
        card.appendChild(createTextElement("div", "symbol", "👟"));
        card.appendChild(createTextElement("span", "tag", service.jenis.toUpperCase()));
      }

      card.appendChild(createTextElement("h3", "", service.nama));
      card.appendChild(createTextElement(
        "p",
        isHomeCatalog ? "" : "service-description",
        service.deskripsi || "Perawatan sepatu oleh tim AjaClean."
      ));

      var price = createTextElement("p", "", "");
      price.appendChild(createTextElement("strong", "", formatCurrency(service.biaya) + " / sepatu"));
      card.appendChild(price);
      card.appendChild(createTextElement(
        "p",
        isHomeCatalog ? "" : "service-duration",
        "Estimasi dasar: " + formatDuration(service.estimasi_menit)
      ));

      var link = createTextElement("a", "button primary", "Pilih layanan");
      link.href = "booking.html?layanan=" + encodeURIComponent(service.id) + "#form-order";
      card.appendChild(link);
      catalog.appendChild(column || card);
    });
  }

  function selectedService() {
    if (!serviceSelect) return null;
    return services.filter(function (service) {
      return service.id === serviceSelect.value;
    })[0] || null;
  }

  function updateSummary() {
    var service = selectedService();
    var count = Number(shoeCount.value);

    if (!service) {
      estimateOutput.textContent = "Pilih layanan";
      totalOutput.textContent = "-";
      submitButton.disabled = true;
      return;
    }

    estimateOutput.textContent = formatDuration(service.estimasi_menit);
    totalOutput.textContent = Number.isSafeInteger(count) && count > 0
      ? formatCurrency(service.biaya * count)
      : "-";
    submitButton.disabled = false;
  }

  function updateDeliveryFields() {
    var needsPickup = deliveryMethod.value === "penjemputan";
    addressField.hidden = !needsPickup;
    addressInput.required = needsPickup;
  }

  function readableOrderError(error) {
    var detail = error && error.message ? error.message : "Silakan coba lagi.";
    if (detail.indexOf("Kuota express") !== -1) return detail;
    if (detail.indexOf("Layanan tidak tersedia") !== -1) {
      return "Layanan ini sudah tidak tersedia. Muat ulang halaman dan pilih layanan lain.";
    }
    return "Pesanan gagal dibuat. " + detail;
  }

  async function loadServices() {
    try {
      var result = await window.db
        .from("layanan")
        .select("id, nama, jenis, biaya, estimasi_menit, deskripsi")
        .eq("aktif", true)
        .order("nama", { ascending: true });

      if (result.error) {
        setCatalogMessage("Daftar layanan tidak dapat dimuat: " + result.error.message);
        if (serviceSelect) {
          serviceSelect.replaceChildren(new Option("Layanan tidak dapat dimuat", ""));
          message.textContent = "Layanan tidak dapat dimuat. Silakan muat ulang halaman.";
        }
        return;
      }

      services = result.data || [];
      if (!services.length) {
        setCatalogMessage("Belum ada layanan aktif. Silakan hubungi AjaClean.");
        if (serviceSelect) {
          serviceSelect.replaceChildren(new Option("Belum ada layanan aktif", ""));
          message.textContent = "Pemesanan belum tersedia karena layanan belum dikonfigurasi.";
        }
        return;
      }

      renderCatalog();

      if (serviceSelect) {
        serviceSelect.replaceChildren(new Option("Pilih layanan", ""));
        services.forEach(function (service) {
          serviceSelect.add(new Option(
            service.nama + " — " + formatCurrency(service.biaya) + " / sepatu",
            service.id
          ));
        });

        var requestedService = new URLSearchParams(window.location.search).get("layanan");
        if (requestedService && services.some(function (service) {
          return service.id === requestedService;
        })) {
          serviceSelect.value = requestedService;
        }
        serviceSelect.disabled = false;
        updateSummary();
      }
    } catch (error) {
      setCatalogMessage("Daftar layanan tidak dapat dimuat: " + (error.message || "Silakan coba lagi."));
      if (serviceSelect) {
        serviceSelect.replaceChildren(new Option("Layanan tidak dapat dimuat", ""));
        message.textContent = "Layanan tidak dapat dimuat. Silakan muat ulang halaman.";
      }
    }
  }

  if (serviceSelect) {
    serviceSelect.addEventListener("change", updateSummary);
    shoeCount.addEventListener("input", updateSummary);
    deliveryMethod.addEventListener("change", updateDeliveryFields);
    closeSuccessButton.addEventListener("click", function () {
      successDialog.close();
    });
    updateDeliveryFields();

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      message.textContent = "";

      var service = selectedService();
      var count = Number(shoeCount.value);
      var brand = document.getElementById("shoeBrand").value.trim();
      var address = addressInput.value.trim();

      if (!service || !Number.isSafeInteger(count) || count < 1 ||
          count > 2147483647 || !brand) {
        message.textContent = "Periksa kembali layanan, merek, dan jumlah sepatu.";
        return;
      }
      if (deliveryMethod.value === "penjemputan" && !address) {
        message.textContent = "Alamat penjemputan wajib diisi.";
        addressInput.focus();
        return;
      }

      submitButton.disabled = true;
      submitButton.textContent = "Menyimpan pesanan...";
      submitButton.setAttribute("aria-busy", "true");

      try {
        var authResult = await window.db.auth.getUser();
        if (authResult.error || !authResult.data.user) {
          message.textContent = authResult.error
            ? "Sesi login tidak dapat diperiksa: " + authResult.error.message
            : "Sesi login tidak ditemukan. Silakan masuk kembali.";
          return;
        }

        var estimatedFinish = new Date(Date.now() + service.estimasi_menit * 60000);
        var result = await window.db
          .from("pesanan")
          .insert({
            pelanggan_id: authResult.data.user.id,
            layanan_id: service.id,
            jumlah_sepatu: count,
            merek_sepatu: brand,
            metode: deliveryMethod.value,
            alamat_penjemputan: deliveryMethod.value === "penjemputan" ? address : null,
            estimasi_selesai: estimatedFinish.toISOString()
          })
          .select("kode_pesanan, total, estimasi_selesai")
          .single();

        if (result.error) {
          message.textContent = readableOrderError(result.error);
          return;
        }
        if (!result.data) {
          message.textContent = "Pesanan tersimpan, tetapi ringkasan pesanan tidak dapat dibaca.";
          return;
        }

        var finish = result.data.estimasi_selesai
          ? new Date(result.data.estimasi_selesai)
          : estimatedFinish;
        var finishText = new Intl.DateTimeFormat("id-ID", {
          dateStyle: "long",
          timeStyle: "short"
        }).format(finish);
        successMessage.textContent = "Pesanan " + result.data.kode_pesanan +
          " berhasil dibuat. Total " + formatCurrency(result.data.total) +
          ". Perkiraan selesai " + finishText + ".";
        if (typeof successDialog.showModal === "function") {
          successDialog.showModal();
        } else {
          message.textContent = successMessage.textContent;
        }

        form.reset();
        serviceSelect.value = "";
        updateDeliveryFields();
        updateSummary();
      } catch (error) {
        message.textContent = readableOrderError(error);
      } finally {
        submitButton.textContent = "Pesan Sekarang";
        submitButton.removeAttribute("aria-busy");
        updateSummary();
      }
    });
  }

  loadServices();
})();