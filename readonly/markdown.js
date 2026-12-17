(function (global) {
  "use strict";

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function inline(raw) {
    var codes = [];
    var text = escapeHtml(raw);

    text = text.replace(/`([^`\n]+)`/g, function (_, code) {
      codes.push(code);
      return "\u0000C" + (codes.length - 1) + "\u0000";
    });

    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, label, url) {
      var safeUrl = url;
      if (!/^(https?:|mailto:)/i.test(safeUrl)) {
        return _;
      }
      return (
        '<a href="' +
        safeUrl +
        '" target="_blank" rel="noopener noreferrer">' +
        label +
        "</a>"
      );
    });

    text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");

    text = text.replace(/\u0000C(\d+)\u0000/g, function (_, index) {
      return "<code>" + codes[Number(index)] + "</code>";
    });

    return text;
  }

  function splitTableRow(line) {
    var value = line.trim();
    if (value.charAt(0) === "|") value = value.slice(1);
    if (value.charAt(value.length - 1) === "|") value = value.slice(0, -1);
    return value.split("|").map(function (cell) {
      return cell.trim();
    });
  }

  function isTableSeparator(line) {
    return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
  }

  function renderTable(headers, aligns, rows) {
    var html = '<div class="table-wrap"><table><thead><tr>';
    headers.forEach(function (cell, index) {
      html +=
        '<th style="text-align:' +
        (aligns[index] || "left") +
        '">' +
        inline(cell) +
        "</th>";
    });
    html += "</tr></thead><tbody>";
    rows.forEach(function (row) {
      html += "<tr>";
      headers.forEach(function (_, index) {
        html +=
          '<td style="text-align:' +
          (aligns[index] || "left") +
          '">' +
          inline(row[index] || "") +
          "</td>";
      });
      html += "</tr>";
    });
    html += "</tbody></table></div>";
    return html;
  }

  function renderMarkdown(source) {
    if (!source) return "";
    var text = String(source).replace(/\r\n?/g, "\n");
    var codeBlocks = [];

    text = text.replace(/```([^\n`]*)\n([\s\S]*?)```/g, function (_, lang, code) {
      codeBlocks.push({
        lang: lang.trim(),
        code: code.replace(/\n$/, "")
      });
      return "\n\u0000CODE" + (codeBlocks.length - 1) + "\u0000\n";
    });

    var lines = text.split("\n");
    var html = [];
    var paragraph = [];
    var i = 0;

    function isBlank(line) {
      return /^\s*$/.test(line);
    }

    function flushParagraph() {
      if (!paragraph.length) return;
      html.push(
        "<p>" +
          paragraph
            .map(function (line) {
              return inline(line);
            })
            .join("<br>") +
          "</p>"
      );
      paragraph = [];
    }

    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();

      if (isBlank(line)) {
        flushParagraph();
        i += 1;
        continue;
      }

      var codeMatch = trimmed.match(/^\u0000CODE(\d+)\u0000$/);
      if (codeMatch) {
        flushParagraph();
        var block = codeBlocks[Number(codeMatch[1])];
        html.push(
          '<pre class="code-block"><code>' +
            escapeHtml(block.code) +
            "</code></pre>"
        );
        i += 1;
        continue;
      }

      var heading = trimmed.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        flushParagraph();
        var level = Math.min(heading[1].length, 4);
        html.push(
          "<h" +
            level +
            ' class="md-heading">' +
            inline(heading[2]) +
            "</h" +
            level +
            ">"
        );
        i += 1;
        continue;
      }

      if (/^(\s*[-*_]\s*){3,}$/.test(trimmed)) {
        flushParagraph();
        html.push("<hr>");
        i += 1;
        continue;
      }

      if (
        line.indexOf("|") !== -1 &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      ) {
        flushParagraph();
        var headers = splitTableRow(line);
        var aligns = splitTableRow(lines[i + 1]).map(function (cell) {
          var value = cell.trim();
          if (/^:?-{2,}:?$/.test(value)) {
            if (value.charAt(0) === ":" && value.charAt(value.length - 1) === ":")
              return "center";
            if (value.charAt(value.length - 1) === ":") return "right";
          }
          return "left";
        });
        i += 2;
        var rows = [];
        while (
          i < lines.length &&
          !isBlank(lines[i]) &&
          lines[i].indexOf("|") !== -1
        ) {
          rows.push(splitTableRow(lines[i]));
          i += 1;
        }
        html.push(renderTable(headers, aligns, rows));
        continue;
      }

      if (/^>\s?/.test(trimmed)) {
        flushParagraph();
        var quoteLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i += 1;
        }
        html.push(
          "<blockquote>" +
            quoteLines
              .map(function (quoteLine) {
                return inline(quoteLine);
              })
              .join("<br>") +
            "</blockquote>"
        );
        continue;
      }

      if (/^\s*[-*+]\s+/.test(line)) {
        flushParagraph();
        var bulletItems = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          bulletItems.push(lines[i].replace(/^\s*[-*+]\s+/, ""));
          i += 1;
        }
        html.push(
          "<ul>" +
            bulletItems
              .map(function (item) {
                return "<li>" + inline(item) + "</li>";
              })
              .join("") +
            "</ul>"
        );
        continue;
      }

      if (/^\s*\d+[.)]\s+/.test(line)) {
        flushParagraph();
        var orderedItems = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          orderedItems.push(lines[i].replace(/^\s*\d+[.)]\s+/, ""));
          i += 1;
        }
        html.push(
          "<ol>" +
            orderedItems
              .map(function (item) {
                return "<li>" + inline(item) + "</li>";
              })
              .join("") +
            "</ol>"
        );
        continue;
      }

      paragraph.push(line);
      i += 1;
    }

    flushParagraph();
    return html.join("\n");
  }

  global.MarkdownLite = {
    render: renderMarkdown,
    escapeHtml: escapeHtml,
    escapeRegExp: escapeRegExp
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = global.MarkdownLite;
  }
})(typeof window !== "undefined" ? window : globalThis);
