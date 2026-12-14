$(function () {
  "use strict";

  // Dieser Code startet erst, wenn das HTML-Dokument vollständig geladen ist.
  // Die Konstanten vermeiden wiederholte Selektoren und Schreibfehler im restlichen Code.
  const DNS_TYPES = ["A", "AAAA", "MX", "NS", "TXT"];
  const STORAGE_KEY = "domainCheckerState";
  const $form = $("#domain-form");
  const $domainInput = $("#domain-input");
  const $checkButton = $("#check-button");
  const $errorMessage = $("#error-message");
  const $loadingState = $("#loading-state");
  const $results = $("#results");

  // Eingabe normalisieren und validieren.

  /**
   * Entfernt Protokoll und Pfad, damit auch kopierte URLs geprüft werden können.
   * Die URL-Klasse wandelt internationale Domains automatisch in Punycode um.
   */
  function normalizeDomain(value) {
    const trimmedValue = value.trim().toLowerCase();

    if (!trimmedValue) {
      return "";
    }

    try {
      const url = new URL(
        trimmedValue.includes("://") ? trimmedValue : `https://${trimmedValue}`,
      );

      return url.hostname.replace(/\.$/, "");
    } catch {
      return "";
    }
  }

  function isValidDomain(domain) {
    const labels = domain.split(".");

    // Eine Domain benötigt mindestens zwei Teile und darf insgesamt höchstens 253 Zeichen haben.
    if (domain.length > 253 || labels.length < 2) {
      return false;
    }

    // Jeder Domainteil muss zwischen 1 und 63 Zeichen lang sein und darf keine Sonderzeichen haben.
    return labels.every(
      (label) =>
        label.length > 0 &&
        label.length <= 63 &&
        /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
    );
  }

  // Ladezustand und Rückmeldungen an den Benutzer steuern.

  function setLoading(isLoading) {
    $checkButton.prop("disabled", isLoading).text(isLoading ? "Wird geprüft …" : "Prüfen");
    // d-none ist eine Bootstrap-Klasse, die ein Element vollständig ausblendet.
    $loadingState.toggleClass("d-none", !isLoading);

    if (isLoading) {
      $results.addClass("d-none");
      hideMessage();
    }
  }

  function showMessage(message, type = "danger") {
    $errorMessage
      .removeClass("d-none alert-danger alert-warning")
      .addClass(`alert-${type}`)
      .text(message);
  }

  function hideMessage() {
    $errorMessage.addClass("d-none").text("");
  }

  // Daten asynchron von den drei externen APIs abrufen.

  function fetchDnsRecord(domain, type) {
    // $.ajax führt die HTTP-Anfrage asynchron aus und erwartet eine JSON-Antwort.
    return Promise.resolve(
      $.ajax({
        url: "https://dns.google/resolve",
        data: { name: domain, type },
        dataType: "json",
        // Nach zehn Sekunden wird eine nicht reagierende API abgebrochen.
        timeout: 10000,
      }),
    ).then((response) => ({ response, type }));
  }

  function fetchRdap(domain) {
    return Promise.resolve(
      $.ajax({
        url: `https://rdap.org/domain/${encodeURIComponent(domain)}`,
        dataType: "json",
        timeout: 10000,
      }),
    );
  }

  function fetchIpInformation(ipAddress) {
    return Promise.resolve(
      $.ajax({
        url: `https://ipwho.is/${encodeURIComponent(ipAddress)}`,
        dataType: "json",
        timeout: 10000,
      }),
    ).then((response) => {
      // ipwho.is kann HTTP 200 liefern und einen Fehler über success: false melden.
      if (!response.success) {
        throw new Error(response.message || "Keine IP-Informationen gefunden.");
      }

      return response;
    });
  }

  // Letzte Abfragen im WebStorage speichern und wiederherstellen.

  function loadState() {
    try {
      // LocalStorage speichert nur Text. JSON.parse wandelt ihn wieder in ein Objekt um.
      const savedState = JSON.parse(localStorage.getItem(STORAGE_KEY));

      return {
        lastDomain: savedState?.lastDomain || "",
        recentDomains: Array.isArray(savedState?.recentDomains) ? savedState.recentDomains : [],
      };
    } catch {
      // Ungültige oder nicht vorhandene gespeicherte Daten ergeben einen leeren Zustand.
      return { lastDomain: "", recentDomains: [] };
    }
  }

  function renderRecentSearches(state) {
    const $recentSearches = $("#recent-searches").empty();
    const hasRecentSearches = state.recentDomains.length > 0;

    $("#recent-searches-section").toggleClass("d-none", !hasRecentSearches);

    state.recentDomains.forEach((domain) => {
      // Die Buttons werden dynamisch erzeugt und anschliessend ins DOM eingefügt.
      $("<button>")
        .attr("type", "button")
        .addClass("btn btn-sm btn-outline-primary recent-search-button")
        .data("domain", domain)
        .text(domain)
        .appendTo($recentSearches);
    });
  }

  function saveSearch(domain) {
    const currentState = loadState();
    // Die aktuelle Domain steht zuerst, Duplikate werden entfernt und maximal fünf bleiben erhalten.
    const recentDomains = [
      domain,
      ...currentState.recentDomains.filter((savedDomain) => savedDomain !== domain),
    ].slice(0, 5);
    const nextState = { lastDomain: domain, recentDomains };

    try {
      // JSON.stringify wandelt das Objekt für LocalStorage in Text um.
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      renderRecentSearches(nextState);
    } catch {
      // Die Abfrage funktioniert auch, wenn WebStorage im Browser deaktiviert ist.
    }
  }

  async function fetchDnsRecords(domain) {
    // map erstellt für jeden gewünschten DNS-Typ eine eigene API-Anfrage.
    const requests = DNS_TYPES.map((type) => fetchDnsRecord(domain, type));
    // allSettled wartet auf alle Anfragen, auch wenn einzelne davon fehlschlagen.
    return Promise.allSettled(requests);
  }

  // API-Antworten aufbereiten und sicher als Text ins DOM einsetzen.

  function formatRecordValue(value) {
    return String(value).replace(/\.$/, "");
  }

  function formatDate(value) {
    if (!value) {
      return "Nicht verfügbar";
    }

    return new Intl.DateTimeFormat("de-CH", { dateStyle: "medium" }).format(new Date(value));
  }

  function findRdapEvent(response, eventAction) {
    return response.events?.find((event) => event.eventAction === eventAction)?.eventDate;
  }

  function findRegistrarName(response) {
    const registrar = response.entities?.find((entity) => entity.roles?.includes("registrar"));
    const vcardEntries = registrar?.vcardArray?.[1] || [];

    // Der Anzeigename befindet sich im fn-Eintrag der RDAP-vCard.
    return vcardEntries.find((entry) => entry[0] === "fn")?.[3] || "Nicht verfügbar";
  }

  function renderRdapData(response) {
    // .text() setzt nur Text ein und führt Inhalte der API nicht als HTML aus.
    $("#rdap-registrar").text(findRegistrarName(response));
    $("#rdap-domain-status").text(response.status?.join(", ") || "Nicht verfügbar");
    $("#rdap-registration-date").text(formatDate(findRdapEvent(response, "registration")));
    $("#rdap-expiration-date").text(formatDate(findRdapEvent(response, "expiration")));
  }

  function findFirstIpv4(settledRequests) {
    // ipwho.is benötigt eine IP-Adresse, deshalb wird der erste erfolgreiche A-Record verwendet.
    const aRequest = settledRequests.find(
      (request) => request.status === "fulfilled" && request.value.type === "A",
    );

    return aRequest?.value.response.Answer?.[0]?.data || "";
  }

  function renderIpInformation(response) {
    const location = [response.city, response.region, response.country].filter(Boolean).join(", ");
    const provider = response.connection?.org || response.connection?.isp;

    $("#ip-address").text(response.ip || "Nicht verfügbar");
    $("#ip-location").text(location || "Nicht verfügbar");
    $("#ip-provider").text(provider || "Nicht verfügbar");
    $("#ip-asn").text(response.connection?.asn ? `AS${response.connection.asn}` : "Nicht verfügbar");
    $("#ip-timezone").text(response.timezone?.id || "Nicht verfügbar");
  }

  function renderDnsRecords(settledRequests) {
    // Alte Tabellenzeilen werden entfernt, bevor die neue Antwort angezeigt wird.
    const $tableBody = $("#dns-results").empty();
    let recordCount = 0;

    settledRequests.forEach((request) => {
      if (request.status !== "fulfilled") {
        return;
      }

      const { response, type } = request.value;

      // Google liefert einzelne Einträge im Answer-Array zurück.
      (response.Answer || []).forEach((answer) => {
        const $row = $("<tr>");
        $("<td>").append($("<span>").addClass("badge text-bg-light border").text(type)).appendTo($row);
        $("<td>").addClass("dns-value").text(formatRecordValue(answer.data)).appendTo($row);
        $("<td>").text(`${answer.TTL} s`).appendTo($row);
        $tableBody.append($row);
        recordCount += 1;
      });
    });

    return recordCount;
  }

  // Erfolgreiche Ergebnisse anzeigen und Teilausfälle als Warnung melden.

  function showResults(domain, settledRequests, rdapRequest, ipRequest) {
    const failedRequests = settledRequests.filter((request) => request.status === "rejected");
    const recordCount = renderDnsRecords(settledRequests);
    const warnings = [];

    if (failedRequests.length === settledRequests.length) {
      throw new Error("Die Google DNS API ist momentan nicht erreichbar. Bitte versuche es später erneut.");
    }

    if (recordCount === 0) {
      throw new Error("Für diese Domain wurden keine DNS-Einträge gefunden.");
    }

    saveSearch(domain);
    $("#result-domain").text(domain);
    $("#result-timestamp").text(
      `Geprüft am ${new Intl.DateTimeFormat("de-CH", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date())}`,
    );

    if (failedRequests.length > 0) {
      $("#dns-status")
        .removeClass("text-bg-success-subtle text-success-emphasis")
        .addClass("text-bg-warning-subtle text-warning-emphasis")
        .text("Teilweise geladen");
      warnings.push("Einige DNS-Eintragstypen konnten nicht geladen werden.");
    } else {
      $("#dns-status")
        .removeClass("text-bg-warning-subtle text-warning-emphasis")
        .addClass("text-bg-success-subtle text-success-emphasis")
        .text("Erreichbar");
    }

    if (rdapRequest.status === "fulfilled") {
      renderRdapData(rdapRequest.value);
      $("#rdap-card").removeClass("d-none");
    } else {
      // Ein Teilausfall verhindert nicht, dass die übrigen Ergebnisse sichtbar bleiben.
      $("#rdap-card").addClass("d-none");
      warnings.push("Die Registrierungsdaten sind momentan nicht verfügbar.");
    }

    if (ipRequest.status === "fulfilled") {
      renderIpInformation(ipRequest.value);
      $("#ip-card").removeClass("d-none");
    } else {
      $("#ip-card").addClass("d-none");
      warnings.push("Die IP- und Netzwerkdaten sind momentan nicht verfügbar.");
    }

    if (warnings.length > 0) {
      showMessage(warnings.join(" "), "warning");
    }

    // fadeIn visualisiert, dass neue Daten im DOM eingesetzt wurden.
    $results.stop(true, true).hide().removeClass("d-none").fadeIn(250);
  }

  // Eventhandler für Eingabe, Suche und gespeicherte Domains.

  $domainInput.on("input", function () {
    $(this).removeClass("is-invalid");
    $("#domain-feedback").removeClass("d-block");
  });

  $form.on("submit", async function (event) {
    // Das Formular soll die Seite nicht neu laden, da die Ergebnisse im DOM angezeigt werden.
    event.preventDefault();

    const domain = normalizeDomain($domainInput.val());

    if (!isValidDomain(domain)) {
      $results.addClass("d-none");
      hideMessage();
      $domainInput.addClass("is-invalid").trigger("focus");
      $("#domain-feedback").addClass("d-block");
      return;
    }

    $domainInput.val(domain).removeClass("is-invalid");
    setLoading(true);

    try {
      // DNS und RDAP sind voneinander unabhängig und werden deshalb parallel geladen.
      const [dnsRequests, [rdapRequest]] = await Promise.all([
        fetchDnsRecords(domain),
        Promise.allSettled([fetchRdap(domain)]),
      ]);
      // Erst nach der DNS-Antwort ist eine IPv4-Adresse für die dritte API verfügbar.
      const ipAddress = findFirstIpv4(dnsRequests);
      const [ipRequest] = await Promise.allSettled([
        ipAddress ? fetchIpInformation(ipAddress) : Promise.reject(new Error("Keine IPv4-Adresse")),
      ]);
      showResults(domain, dnsRequests, rdapRequest, ipRequest);
    } catch (error) {
      // Unerwartete Fehler werden als verständliche Meldung im DOM angezeigt.
      showMessage(error.message);
    } finally {
      // finally läuft bei Erfolg und bei Fehlern, damit der Ladezustand immer beendet wird.
      setLoading(false);
    }
  });

  $("#recent-searches").on("click", ".recent-search-button", function () {
    // Delegation ist nötig, weil die Verlauf-Buttons erst später dynamisch erzeugt werden.
    $domainInput.val($(this).data("domain"));
    $form.trigger("submit");
  });

  $("#clear-history-button").on("click", function () {
    localStorage.removeItem(STORAGE_KEY);
    renderRecentSearches({ lastDomain: "", recentDomains: [] });
  });

  const initialState = loadState();
  renderRecentSearches(initialState);

  if (initialState.lastDomain) {
    // Nach einem Refresh wird die letzte Domain eingesetzt und mit aktuellen API-Daten neu geprüft.
    $domainInput.val(initialState.lastDomain);
    $form.trigger("submit");
  }
});
