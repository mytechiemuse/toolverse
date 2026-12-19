#!/usr/bin/env python3
"""TOOLVERSE static site generator. Run: python build.py site"""
import os, sys, json, shutil, datetime
from html import escape as E

# ---------------- CONFIG (edit these) ----------------
SITE = "https://YOUR-USERNAME.github.io/toolverse"  # no trailing slash; use your domain later
PUB, SLOT = "", ""      # AdSense: "ca-pub-XXXXXXXXXXXXXXXX" and an ad-unit slot id. Empty = no ads load.
EMAIL = ""              # public contact email (shown on Contact page if set)
NEWS = ""               # newsletter form action URL (e.g. Formspree/Buttondown). Empty = section hidden.
# -----------------------------------------------------
OUT = sys.argv[1] if len(sys.argv) > 1 else "site"
TODAY = datetime.date.today().isoformat()
CATS = {"Image": "🖼️", "Text": "✍️", "Calculators": "🧮", "Developer": "💻", "Other": "⚡"}
STEPS = {
 "Image": ["Choose an image from your device (it never leaves your browser).", "Adjust the options shown above the preview.", "Check the preview and click Download."],
 "Text": ["Type or paste your text into the input box.", "Pick an option if one is shown.", "Read or copy the instant result."],
 "Calculators": ["Enter your numbers in the fields.", "The result updates instantly as you type.", "Change any value to compare scenarios."],
 "Developer": ["Paste your input or choose a value.", "Select an action or mode.", "Copy the output into your project."],
 "Other": ["Enter your settings or text.", "Generate or start the tool.", "Copy, download or use the result."]}
# slug, title, category, description, example, faq question, faq answer
T = [
("image-compressor","Image Compressor","Image","Reduce image file size with an adjustable quality slider. Great for faster websites and email attachments.","A 4 MB photo at quality 70 often drops below 1 MB.","Is my image uploaded?","No. Compression runs locally in your browser using canvas."),
("image-resizer","Image Resizer","Image","Resize images to exact pixel dimensions while keeping the aspect ratio when only one side is set.","Enter width 800 and leave height empty to scale proportionally.","Will quality drop?","Shrinking keeps images sharp; enlarging may look soft."),
("jpg-to-png-converter","JPG to PNG Converter","Image","Convert JPG photos to lossless PNG files instantly, with no upload.","Convert a logo.jpg into logo.png for editing.","Does converting improve quality?","No. PNG stores the pixels losslessly but cannot restore detail already lost in the JPG."),
("png-to-jpg-converter","PNG to JPG Converter","Image","Turn PNG images into smaller JPG files. Transparent areas become white.","Convert a 3 MB screenshot to a ~400 KB JPG.","What happens to transparency?","JPG has no transparency, so transparent pixels are filled with white."),
("image-to-webp-converter","Image to WebP Converter","Image","Convert JPG or PNG images to modern WebP for faster page loads.","A 500 KB PNG often becomes a 100 KB WebP.","Do all browsers support WebP?","All current major browsers do. If yours cannot encode WebP you will see a message."),
("image-cropper","Image Cropper","Image","Crop an image by entering the start position and size in pixels.","X 100, Y 50, width 400, height 300 crops that region.","What if I leave width empty?","The crop extends to the full image width."),
("image-background-color-changer","Image Background Color Changer","Image","Fill the transparent background of a PNG or WebP with any colour.","Place a transparent logo on navy #0b1530.","Does it remove backgrounds?","No. It colours transparent areas; it does not cut out objects."),
("image-preview-tool","Image Preview Tool","Image","Preview any image and instantly see its pixel dimensions and size.","Check a photo's width and height before uploading it.","Which formats work?","Any format your browser can display, such as JPG, PNG, GIF, WebP and SVG."),
("word-counter","Word Counter","Text","Count words, characters, sentences and paragraphs with an estimated reading time.","Paste a 500-word essay to see about 3 minutes of reading time.","How is reading time estimated?","We divide the word count by an average adult reading speed of 238 words per minute."),
("character-counter","Character Counter","Text","Count characters with and without spaces, plus lines. Handy for social posts and meta descriptions.","Check a meta description stays near 155 characters.","Are emojis counted?","Yes, each emoji counts as one character."),
("text-case-converter","Text Case Converter","Text","Convert text to UPPERCASE, lowercase, Title Case, Sentence case or camelCase.","hello world → Hello World","Does it support other languages?","Case rules apply to any alphabet that has upper and lower case."),
("remove-duplicate-lines","Remove Duplicate Lines","Text","Delete repeated lines from a list while keeping the first occurrence in order.","A list with 10 repeated emails becomes a clean unique list.","Can I ignore case?","Yes, tick the ignore case option."),
("text-reverser","Text Reverser","Text","Reverse characters, word order or line order of any text.","Hello World → dlroW olleH","Can I reverse only the words?","Choose Reverse word order in the mode menu."),
("lorem-ipsum-generator","Lorem Ipsum Generator","Text","Generate placeholder paragraphs for mockups and layouts.","Create 3 paragraphs for a blog template.","Is the text random?","Yes. Each click creates new paragraphs from classic Latin words."),
("percentage-calculator","Percentage Calculator","Calculators","Find a percentage of a number, what percent one number is of another, and percentage change.","20% of 150 = 30","How is percentage change calculated?","(new − old) ÷ old × 100."),
("age-calculator","Age Calculator","Calculators","Calculate your exact age in years, months and days from your date of birth.","Born 1 Jan 2000 → shows your age in years, months and days today.","Is my birthday saved?","No. Everything is computed in your browser and nothing is stored."),
("bmi-calculator","BMI Calculator","Calculators","Calculate body mass index from weight in kg and height in cm.","70 kg and 175 cm gives a BMI of 22.9.","Is BMI a diagnosis?","No. It is a general screening number; ask a health professional for advice."),
("loan-calculator","Loan Calculator","Calculators","Estimate monthly payment, total repayment and interest for a fixed-rate loan.","100,000 at 7% for 10 years.","Does it include fees?","No. It covers principal and interest only."),
("discount-calculator","Discount Calculator","Calculators","Work out the sale price and savings after a percentage discount.","100 with 25% off = 75, saving 25.","Can I use any currency?","Yes. The calculator is currency-neutral."),
("scientific-calculator","Scientific Calculator","Calculators","Evaluate expressions with sin, cos, tan, log, ln, sqrt, powers, pi and brackets.","sin(30)*2+sqrt(16) = 5","Degrees or radians?","Use the Angles menu to switch between them."),
("json-formatter","JSON Formatter","Developer","Validate, beautify or minify JSON and see clear error messages.","Paste a minified API response to read it easily.","Is my JSON sent anywhere?","No. Parsing happens in your browser."),
("base64-encoder-decoder","Base64 Encoder & Decoder","Developer","Encode text to Base64 or decode Base64 back to text, with full Unicode support.","Hello → SGVsbG8=","Is Base64 encryption?","No. It is an encoding and offers no security."),
("url-encoder-decoder","URL Encoder & Decoder","Developer","Percent-encode or decode text for safe use in URLs and query strings.","a b&c → a%20b%26c","Which function is used?","encodeURIComponent and decodeURIComponent."),
("html-minifier","HTML Minifier","Developer","Remove comments and extra whitespace from HTML to reduce file size.","Shrink a 20 KB template by removing indentation.","Is it safe for all HTML?","Avoid it for content in pre or textarea tags, where whitespace matters."),
("color-code-converter","Color Code Converter","Developer","Convert HEX colours to RGB and HSL and pick colours visually.","#0ea5e9 = rgb(14, 165, 233)","Are 3-digit HEX codes supported?","Yes, #0af is expanded to #00aaff."),
("qr-code-generator","QR Code Generator","Other","Create a QR code for any URL or text and download it as a scalable SVG.","Enter your website URL and download the code for print.","Do QR codes expire?","No. These are static codes that work forever."),
("random-password-generator","Random Password Generator","Other","Generate strong random passwords with the browser's cryptographic random generator.","Use 16+ characters with all character types.","Are passwords stored?","No. They are created on your device and never sent anywhere."),
("random-number-generator","Random Number Generator","Other","Generate one or many random whole numbers in any range.","Pick 5 numbers between 1 and 49.","Is it truly random?","It uses the browser's cryptographic random source."),
("unit-converter","Unit Converter","Other","Convert length, weight, volume and temperature units.","5 km = 3.106856 mi","How accurate is it?","Conversions use exact standard factors."),
("stopwatch-timer","Stopwatch & Timer","Other","A precise stopwatch with laps and a countdown timer with an alarm sound.","Set a 25-minute focus timer.","Does the timer work in another tab?","Yes, it stays accurate because it uses the system clock."),
]
POPULAR = ["image-compressor","word-counter","qr-code-generator","json-formatter","percentage-calculator","random-password-generator","age-calculator","unit-converter"]
LEGAL = {
 "about": ("About Us", "<p>TOOLVERSE offers free online tools that run directly in your browser. Our aim is simple: fast, private, genuinely useful utilities for everyone, worldwide.</p><p>The site is an independent project and is not a registered company listing.</p>"),
 "contact": ("Contact Us", "<p>Questions, bug reports or tool suggestions are welcome.</p>" + (f'<p>Email: <a href="mailto:{E(EMAIL)}">{E(EMAIL)}</a></p>' if EMAIL else "<p>A contact address will be published here soon.</p>")),
 "privacy-policy": ("Privacy Policy", "<p>Our tools process your files and text locally in your browser. We do not upload, store or view images, text or other data you enter.</p><p>The site is hosted on GitHub Pages, which may log basic request data such as IP addresses. We do not require accounts.</p><p>If advertising is enabled, Google and its partners may use cookies to show and measure ads. You can manage ad personalisation at adssettings.google.com. Where required by law, we request consent before personalised ads.</p><p>Contact us through the Contact page for privacy questions.</p>"),
 "terms": ("Terms and Conditions", "<p>By using TOOLVERSE you agree to use the tools lawfully. The tools are provided as is, without warranties. We may change or remove tools at any time. You are responsible for checking results before relying on them.</p>"),
 "disclaimer": ("Disclaimer", "<p>Results from calculators (including BMI and loan tools) are estimates for general information only and are not medical, financial or legal advice. Always consult a qualified professional for important decisions.</p>"),
 "cookie-policy": ("Cookie Policy", "<p>TOOLVERSE does not set its own cookies. If advertising is enabled, third-party vendors such as Google may use cookies to serve and measure ads. You can control cookies in your browser settings.</p>"),
}
FAQ = [("Are the tools really free?","Yes. Every tool is free with no sign-up."),("Are my files uploaded?","No. Tools run in your browser, so your files and text stay on your device."),("Do the tools work on mobile?","Yes. The site is responsive and works on phones, tablets and desktops."),("Can I suggest a new tool?","Yes, use the Contact page.")]

def w(p, s):
    p = os.path.join(OUT, p); os.makedirs(os.path.dirname(p) or ".", exist_ok=True)
    open(p, "w", encoding="utf-8").write(s)
def ad():
    if PUB and SLOT:
        return f'<aside class="ad" aria-label="Advertisement"><ins class="adsbygoogle" style="display:block" data-ad-client="{PUB}" data-ad-slot="{SLOT}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({{}});</script></aside>'
    return "<!-- Ad slot: set PUB and SLOT in build.py after AdSense approval -->"
def ld(o): return '<script type="application/ld+json">' + json.dumps(o, ensure_ascii=False) + "</script>"
def page(title, desc, path, body, d, extra="", scripts=""):
    url = f"{SITE}/{path}"
    ads = f'<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={PUB}" crossorigin="anonymous"></script>' if PUB else ""
    nav = "".join(f'<a href="{d}#c-{c}">{c}</a>' for c in CATS)
    leg = "".join(f'<a href="{d}{k}/">{v[0]}</a>' for k, v in LEGAL.items())
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{E(title)}</title><meta name="description" content="{E(desc)}"><link rel="canonical" href="{url}">
<meta property="og:title" content="{E(title)}"><meta property="og:description" content="{E(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="{url}"><meta property="og:site_name" content="TOOLVERSE"><meta name="twitter:card" content="summary">
<meta name="theme-color" content="#0b1530"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E🛠️%3C/text%3E%3C/svg%3E">
<link rel="stylesheet" href="{d}style.css">{ads}{extra}</head><body>
<header><div class="w"><a class="logo" href="{d}" aria-label="TOOLVERSE home">TOOL<b>VERSE</b></a><nav aria-label="Main">{nav}</nav></div></header>
{body}
<footer><div class="w"><p><b style="color:#fff">TOOLVERSE</b> — free online tools that run in your browser.</p><p>{leg}</p><p>© {datetime.date.today().year} TOOLVERSE</p></div></footer>{scripts}</body></html>'''
def card(t, d):
    s, ti, c, de = t[:4]
    return f'<a class="card" href="{d}{s}/" data-k="{E((ti+" "+c+" "+de).lower())}"><span class="ic">{CATS[c]}</span><h3>{E(ti)}</h3><p>{E(de.split(". ")[0].rstrip("."))}.</p></a>'

# ---------------- home ----------------
by = {s: t for t in T for s in [t[0]]}
pop = "".join(card(by[s], "") for s in POPULAR)
rec = "".join(card(t, "") for t in reversed(T[-6:]))
cats = "".join(f'<section id="c-{c}"><h2>{CATS[c]} {c} tools</h2><div class="grid">' + "".join(card(t, "") for t in T if t[2] == c) + "</div></section>" for c in CATS)
why = "".join(f'<div class="card"><h3>{a}</h3><p>{b}</p></div>' for a, b in [("🔒 Private by design","Files and text are processed locally and never uploaded."),("⚡ Fast and light","Plain HTML, CSS and JavaScript with no heavy frameworks."),("🌍 Made for everyone","Free, no sign-up, works on any device worldwide."),("✅ Genuinely useful","Every tool is tested and built to solve a real task.")])
faq = "".join(f"<details><summary>{E(q)}</summary><p>{E(a)}</p></details>" for q, a in FAQ)
news = f'<section><div class="dark"><h2>Get new tools first</h2><form action="{E(NEWS)}" method="post"><label style="color:#fff">Email<input type="email" name="email" required autocomplete="email"></label><button class="btn" type="submit">Subscribe</button></form></div></section>' if NEWS else ""
home = f'''<div class="hero"><div class="w"><h1>Free Online Tools for Everything.</h1><p>{len(T)} fast, private tools for images, text, maths, developers and more. No sign-up. Everything runs in your browser.</p><input id="s" type="search" placeholder="Search tools, e.g. compress image" aria-label="Search tools" autocomplete="off"></div></div>
<main class="w"><section id="results" hidden><h2>Search results</h2><div class="grid" id="rg"></div><p id="nr" hidden>No tools found. Try another word.</p></section>
<section id="popular"><h2>Popular tools</h2><div class="grid">{pop}</div></section>{ad()}{cats}
<section><h2>Recently added</h2><div class="grid">{rec}</div></section>{ad()}
<section><h2>Why choose TOOLVERSE?</h2><div class="grid">{why}</div></section>
<section><h2>Frequently asked questions</h2>{faq}</section>
<section><h2>Free online tools you can trust</h2><p>TOOLVERSE brings everyday utilities together in one clean place: compress or convert images, count words, calculate percentages, format JSON, generate QR codes and secure passwords. Because every tool runs inside your browser, your data stays with you and results appear instantly.</p><p>Each tool has its own page with clear instructions, examples and answers to common questions, so you can get the job done quickly on desktop or mobile.</p></section>{news}</main>
<script>const s=document.getElementById("s"),R=document.getElementById("results"),G=document.getElementById("rg"),N=document.getElementById("nr"),all=[...document.querySelectorAll("#popular .card, [id^=c-] .card")];
s.addEventListener("input",()=>{{const q=s.value.trim().toLowerCase();R.hidden=!q;if(!q)return;const seen=new Set,m=all.filter(c=>c.dataset.k.includes(q)&&!seen.has(c.href)&&seen.add(c.href));G.innerHTML="";m.forEach(c=>G.appendChild(c.cloneNode(true)));N.hidden=m.length>0}});</script>'''
w("index.html", page("TOOLVERSE – Free Online Tools for Images, Text, Calculators & Developers", f"Use {len(T)} free online tools: image compressor, word counter, QR code generator, JSON formatter and more. Fast, private, no sign-up.", "", home, "",
  ld({"@context":"https://schema.org","@type":"WebSite","name":"TOOLVERSE","url":SITE+"/"}) + ld({"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":q,"acceptedAnswer":{"@type":"Answer","text":a}} for q,a in FAQ]})))

# ---------------- tools ----------------
for s, ti, c, de, ex, q, a in T:
    rel = "".join(card(t, "../") for t in T if t[2] == c and t[0] != s)[:0] or "".join(card(t, "../") for t in [x for x in T if x[2] == c and x[0] != s][:4])
    lib = '<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"></script>' if s == "qr-code-generator" else ""
    body = f'''<div class="w"><nav class="crumb" aria-label="Breadcrumb"><a href="../">Home</a> › <a href="../#c-{c}">{c}</a> › {E(ti)}</nav><h1>{E(ti)}</h1><p>{E(de)}</p>{ad()}
<div class="layout"><main><div class="tool" id="tool" data-t="{s}"><noscript>Please enable JavaScript to use this tool.</noscript></div>{ad()}
<h2>How to use {E(ti)}</h2><ol>{"".join(f"<li>{E(x)}</li>" for x in STEPS[c])}</ol><h2>Example</h2><p>{E(ex)}</p>
<h2>Frequently asked questions</h2><details open><summary>{E(q)}</summary><p>{E(a)}</p></details><details><summary>Is {E(ti)} free?</summary><p>Yes, it is completely free with no sign-up and works in your browser.</p></details></main>
<aside><h2>Related tools</h2><div class="grid" style="grid-template-columns:1fr">{rel}</div>{ad()}</aside></div></div>'''
    sd = ld({"@context":"https://schema.org","@type":"WebApplication","name":ti,"url":f"{SITE}/{s}/","description":de,"applicationCategory":"UtilitiesApplication","operatingSystem":"Any","offers":{"@type":"Offer","price":"0","priceCurrency":"USD"}}) + ld({"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":SITE+"/"},{"@type":"ListItem","position":2,"name":c,"item":f"{SITE}/#c-{c}"},{"@type":"ListItem","position":3,"name":ti}]}) + ld({"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":q,"acceptedAnswer":{"@type":"Answer","text":a}}]})
    w(f"{s}/index.html", page(f"{ti} – Free Online Tool | TOOLVERSE", de[:155], f"{s}/", body, "../", sd, lib + '<script src="../tools.js"></script>'))

# ---------------- legal, 404, SEO files, assets ----------------
for k, (ti, txt) in LEGAL.items():
    w(f"{k}/index.html", page(f"{ti} | TOOLVERSE", f"{ti} for TOOLVERSE free online tools.", f"{k}/", f'<main class="w"><h1>{ti}</h1>{txt}<p><small>Last updated: {TODAY}</small></p></main>', "../"))
w("404.html", page("Page not found | TOOLVERSE", "Page not found.", "404.html", '<main class="w"><h1>Page not found</h1><p><a href="/">Back to all tools</a></p></main>', "/"))
urls = [""] + [f"{t[0]}/" for t in T] + [f"{k}/" for k in LEGAL]
w("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join(f"<url><loc>{SITE}/{u}</loc><lastmod>{TODAY}</lastmod></url>" for u in urls) + "</urlset>")
w("robots.txt", f"User-agent: *\nAllow: /\nSitemap: {SITE}/sitemap.xml\n")
for f in ("style.css", "tools.js"): shutil.copy(os.path.join("assets", f), os.path.join(OUT, f))
print(f"Built {len(T)} tools, {len(urls)} URLs -> {OUT}/")
