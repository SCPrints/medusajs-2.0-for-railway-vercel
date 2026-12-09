The fonts customers can pick for text in the Studio, installed in the backend image so the
print file and proof are drawn in the customer's font (see the Dockerfile). TTF files from
Google Fonts (fonts.googleapis.com/css2, requested without a browser user agent), all under
the SIL Open Font License. When the Studio's font picker gains a font, add its file here:
`pnpm check-sync` fails until you do. Name files `FamilyWithoutSpaces-Regular.ttf` / `-Bold.ttf`.
