# Button-Komponente - Single Source of Truth

Status: current  
Zielrolle: ui-design-contract  
Ziel-SSOT für die zentrale Button-Komponente. Historische Konvertierungs- und Testdetails sind nicht normativ.

## Governance-Grenzen

- Der normative Kern dieses Dokuments sind Ziel, Architektur, API, Varianten, Größen, Zustände, Accessibility und Best Practices der zentralen Button-Komponente.
- Implementierte Instanzen, Testnotizen, Produktionsstatus, Versionen und Konvertierungsdetails sind historische Nachweise oder Snapshots und nicht normativ.
- Aktuelle Test- und Validierungsregeln liegen in `docs/TESTING_STANDARDS.md`; dieses Dokument ersetzt sie nicht.
- Dieses Dokument definiert keine produktive Änderung an `client/src/components/ui/button.tsx`, sondern beschreibt den UI-Design-Vertrag.

Zentrale, konsistente Button-Komponente für die gesamte Anwendung.
Basiert auf `class-variance-authority` (CVA) für flexible Variant-Management.

---

## Ziel
- **Einheitliches Button-Verhalten und -Styling** in der gesamten App
- **Keine nativen `<button>` HTML-Elemente** mehr im Code
- **Vorhersehbare, testbare Styling-Logik** durch CVA
- **Barrierefreie** Implementierung mit ARIA-Attributen
- **Konsistente Dimensionen** via CSS-Variablen

---

## Architektur
- **Single File**: `client/src/components/ui/button.tsx`
- **Framework**: React 18+ mit TypeScript
- **Styling**: Tailwind CSS + class-variance-authority (CVA)
- **CSS-Variablen**: `--ui-button-height` (2rem/32px), Theme-Farben
- **Spacing**: Button definiert keine globale Margin; Abstände werden vom jeweiligen Layout-Kontext festgelegt.

---

## API

```tsx
<Button 
  variant="default" | "outline" | "secondary" | "ghost" | "menuRow" | "navToggle" | "swatch" | "pauseEnd"
  size="default" | "sm" | "lg" | "icon" | "iconLg" | "swatch" | "fill"
  disabled?: boolean
  asChild?: boolean  // Radix-UI Slot
  onClick?: (event) => void
  className?: string  // Nur Layout: Abstand, Größe, Position, Flex/Grid, hidden
  aria-label?: string  // Für Icon-Buttons
  children: React.ReactNode
/>
```

---

## Farben

Verbindlich ist der Farbvertrag in `client/src/STYLE_GUIDE.md`. Rot ist in
Bedienelementen Fehlern vorbehalten; Löschen, Leeren und Zurücksetzen sind
neutrale Aktionen (`outline`, `ghost` oder `secondary`) in Ruhe, Hover und
Fokus. Beschriftung, Tooltip und nötige Bestätigungen bleiben erhalten; auch
die bestätigende Schaltfläche einer Löschbestätigung ist neutral. Eine
destruktive rote Button-Variante gibt es nicht; die rote Fehlerfläche
(`--destructive`) gehört allein zu Fehlermeldungen und Fehler-Toasts.

## Varianten (CVA-definiert)
| Variante | Zweck | Styling |
|----------|-------|---------|
| `default` | Die eine Primäraktion einer Ansicht | `--primary` (Grün, `#15803d`), Hover `--primary-hover` |
| `outline` | Sekundäraktion | Border, transparent BG |
| `secondary` | Alternative Aktion | Grau, Hover: dunkler grau |
| `ghost` | Subtil / Navigation | Transparent, Hover: leicht grau |
| `menuRow` | Zeile in einer per Tastatur navigierbaren Liste (Beispielmenü) | Volle Breite, linksbündig; die Liste zeichnet die Tastaturauswahl, daher kein eigener Fokusring |
| `navToggle` | Runder Umschalter der mobilen Navigation | Transparent; ausgewählt (`aria-pressed`) `--primary` |
| `swatch` | Farbvorgabe; Füllung per `style` | Ausgewählt (`aria-pressed`) mit Ring `--ring` |
| `pauseEnd` | Pause-Segment am rechten Rand des Simulieren-Buttons (Eltern positionieren es) | Gelb, linke Trennlinie, Fokusring innen |

Textlinks sind keine Button-Variante: Sie nutzen `LinkButton`
(`client/src/components/ui/link-button.tsx`), Info-Token Cyan, gepunktet
unterstrichen.

## Größen (CVA-definiert)
| Größe | Padding | Einsatz |
|-------|---------|---------|
| `default` | `var(--ui-button-height)` plus Standard-Padding | Standard Button |
| `sm` | `var(--ui-button-height)` plus kompakteres Padding | Kompakt |
| `lg` | `var(--ui-button-height)` plus größeres Padding | Prominent |
| `icon` | quadratisch auf `var(--ui-button-height)` | Icon-only Buttons |
| `iconLg` | wie `icon`, Icon 20px | Icon-only Buttons mit größerem Symbol |
| `swatch` | 24px quadratisch | Farbvorgaben |
| `fill` | Höhe vom Elternelement, Padding 8px | positionierte Segmente (`pauseEnd`) |

Die Basisgröße beträgt aktuell 32px. Mobile Panel-/FAB-Steuerelemente können
über den bestehenden mobilen Touch-Target-Token auf 52px gesetzt werden; die
Desktop-Basis bleibt davon unverändert.

 ---

 ## Zustände
- **Normal** → Standard Button
- **Hover** → Farbänderung (Variant-abhängig)
- **Focus** → Ring um Button (Focus-visible)
- **Active** → Gedrückt-Zustand
- **Disabled** → Kein Klick, reduzierte Opazität

---

## Accessibility
- ✅ Native `<button>`-Semantik
- ✅ Vollständige Tastaturbedienung (Tab, Enter, Space)
- ✅ ARIA-Attribute für Icon-Buttons (`aria-label`)
- ✅ Focus-Indikator sichtbar (ring-2)
- ✅ Farbkontrast nach dem Farbvertrag (`client/src/STYLE_GUIDE.md`, Abschnitt 3): Text mindestens 4,5:1 in Ruhe, Hover und Fokus, Fokusring und Begrenzungen mindestens 3:1; gemessen in `tests/client/color-contract.test.ts` und `e2e/color-contrast.spec.ts`
- ✅ forwardRef für direkte Zugriffe auf DOM-Element

---

## Best Practices
- ✅ **Immer** die `Button`-Komponente verwenden
- ✅ `variant="ghost"` für Menü-Items und Navigation
- ✅ `size="icon"` für Icon-only Buttons mit `aria-label`
- ✅ `variant="outline"` für Abbrechen/Cancel-Aktionen
- ✅ `variant="default"` für primäre Aktionen
- ✅ **KEINE** nativen `<button>` HTML-Elemente mehr
- ✅ **KEINE** Inline-Styles für Button-spezifische Styling
- ✅ `className` trägt nur Layout. Farben, Rahmenfarben, Ringe, Deckkraft und
  Zustandsselektoren (`hover:`, `focus-visible:`, `data-[…]:`, `aria-[…]:`,
  `group-hover:` …) gehören in eine Variante (ADR 0011). Die ESLint-Regel
  `unosim/ui-classname-layout-only` prüft das.
- ✅ Auswahlzustände über ARIA (`aria-pressed`) ausdrücken, nicht über Klassen

---

## Implementierte Button-Instanzen (nicht normativer Snapshot)

Dieser Abschnitt dokumentiert einen historischen Stand der Migration und dient nur als Orientierung. Der aktuelle Nutzungsstand ergibt sich aus der Codebasis.

### arduino-simulator.tsx
- 5 Menü-Buttons: File, Edit, Sketch, Tools, Help (`variant="ghost"`)
- Mobile Panel Toggle-Buttons (`variant="navToggle" size="icon"`, `aria-pressed`)

### arduino-board.tsx
- Dialog-Buttons: Abbrechen (`outline`), Bestätigung (`default`)

### settings-dialog.tsx
- Farb-Preset-Buttons (`variant="swatch" size="swatch"`, `aria-pressed`)

### sidebar.tsx
- SidebarRail Toggle-Button (`variant="ghost" size="icon"`)

### Weitere Standard-Buttons
- Carousel Navigation (carousel.tsx)
- Parser Output Aktionen (parser-output.tsx)
- Input Groups (input-group.tsx)
- Compilation Output Controls (compilation-output.tsx)
- Examples Menu (examples-menu.tsx)
- Sketch Tabs (sketch-tabs.tsx)

---

## Quelldatei
```
client/src/components/ui/button.tsx
```

**Länge**: 71 Zeilen  
**Abhängigkeiten**: 
- `@radix-ui/react-slot` (Slot-Komponente)
- `class-variance-authority` (CVA)
- `@/lib/utils` (cn-Utility)

---

## Beispiele

### Standard Button
```tsx
<Button variant="default" onClick={handleSave}>
  Speichern
</Button>
```

### Icon Button mit Label
```tsx
<Button 
  variant="ghost" 
  size="icon"
  aria-label="Close"
>
  <X className="w-4 h-4" />
</Button>
```

### Ghost Button für Menü
```tsx
<Button 
  variant="ghost" 
  className="menu-item"
  tabIndex={0}
>
  File
</Button>
```

### Ausgewählter Zustand (z.B. Mobile Panel)
```tsx
<Button
  variant="navToggle"
  size="icon"
  aria-label="Serial Output"
  aria-pressed={isActive}
>
  <Icon />
</Button>
```

---

## Tests (nicht normativer Nachweis)

Dieser Abschnitt bleibt als historischer Nachweis erhalten. Aktuelle Testanforderungen und Gates sind in `docs/TESTING_STANDARDS.md` definiert.

- ✅ Build erfolgreich ohne TypeScript-Fehler
- ✅ Alle 14 nativen `<button>` Elemente konvertiert
- ✅ Kein mehr nativen HTML-Buttons im Codebase
- ✅ Konsistente Dimensionen via `--ui-button-height`
- ✅ Alle Variant-Kombinationen funktional

---

## Status (historischer Abschlussstand)

Dieser Abschnitt beschreibt den Abschlussstand der ursprünglichen Button-Konvertierung und ist kein aktueller Umsetzungsplan.

- ✅ **PRODUCTION-READY**
- Komplette Konvertierung aller nativen Buttons abgeschlossen
- Zentrale Source-of-Truth etabliert
- Build validiert

**Version**: 2.0 (Final)  
**Datum**: 23. Januar 2026  
**Konvertiert von**: 14 nativen `<button>` Elementen zu einheitlicher Button-Komponente

---

## Tests - Details (Archiv, nicht normativ)

 ---

 ### Unit Tests
 - Button rendert korrekt
 - Text wird angezeigt
 - `onClick` wird ausgelöst
 - Kein Klick bei `disabled`
 - Kein Klick bei `loading`
 - `aria-busy` bei Loading gesetzt

 ---

 ### Accessibility Tests
 - Fokus per Tab möglich
 - Aktivierung per Enter / Space
 - Disabled Buttons nicht aktivierbar

 ---

 ### Beispiel-Test

 ```ts
 render(<Button loading>Speichern</Button>);
 expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true');
 ```

 ---

 ## Status
 - Minimal
 - Verständlich
 - Testbar

 Version: 1.0
