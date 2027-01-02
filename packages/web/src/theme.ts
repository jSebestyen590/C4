import {
  Autocomplete,
  Badge,
  Button,
  Checkbox,
  Chip,
  createTheme,
  FileInput,
  MultiSelect,
  NumberInput,
  PasswordInput,
  InputClearButton,
  Pill,
  Popover,
  SegmentedControl,
  Select,
  Switch,
  Tabs,
  CloseButton,
  Combobox,
  Textarea,
  TagsInput,
  TextInput,
} from '@mantine/core';

/**
 * Lists of Select, MultiSelect, ... next to the on-screen keyboard: Mantine freezes the side (below / above)
 * when the list opens, which is before the keyboard is up, so the list stayed hidden behind it. On touch
 * devices the side may change while the list is open, and the list is only as high as the visible space.
 */
const TOUCH = globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false;
const LISTEN_HOEHE = 'min(220px, var(--liste-platz, 220px))';

// Mobile first: "md" inputs/buttons are 42px tall (our minimum tap target) with a 16px font (iOS Safari zooms
// into inputs with a smaller font on focus).
export const theme = createTheme({
  primaryColor: 'indigo',
  defaultRadius: 'md',
  // Mantine's default is `default`, which takes the pointer away from links (Anchor), switches and checkboxes.
  cursorType: 'pointer',
  components: {
    Button: Button.extend({ defaultProps: { size: 'md' } }),
    // Free text fields describe things (Schulung, Event, Beleg ...), not the signed-in person: stop iOS
    // from suggesting the own name/address. Fields for person data set explicit tokens (ProfilPage).
    TextInput: TextInput.extend({ defaultProps: { size: 'md', autoComplete: 'off' } }),
    PasswordInput: PasswordInput.extend({
      defaultProps: {
        size: 'md',
        rightSectionWidth: '2.625rem',
        // Mantine's default label is English; the toggle fills the 42px field height.
        visibilityToggleButtonProps: {
          'aria-label': 'Passwort anzeigen oder verbergen',
          style: { width: '2.625rem', height: '2.625rem', flexShrink: 0 },
        },
      },
    }),
    Pill: Pill.extend({ defaultProps: { removeButtonProps: { 'aria-label': 'Entfernen' } } }),
    // Clear buttons of Select/TimePicker/... and other close buttons: 42px touch target.
    CloseButton: CloseButton.extend({ styles: { root: { '--cb-size': '2.625rem' } } }),
    // The clear button inside Select/DateInput/...: same size, German name.
    InputClearButton: InputClearButton.extend({
      defaultProps: { 'aria-label': 'Leeren' },
      styles: {
        // Inside the 42px field minus its 1px border, so it doesn't cover the border or the focus ring.
        root: {
          '--cb-size': '2.5rem',
          '--cb-icon-size': '1.125rem',
          width: '2.5rem',
          height: '2.5rem',
          minWidth: '2.5rem',
          backgroundColor: 'transparent',
        },
      },
    }),
    // Mantine fixes `default`, so a badge in a clickable row or tab lost the pointer.
    Badge: Badge.extend({ styles: { root: { cursor: 'inherit' } } }),
    // Tab rows and switch rows: 42px touch target.
    // Dropdowns (Select, MultiSelect, Menu, ...) use `position: fixed` instead of Mantine's default `absolute`.
    // Modal and Drawer are fixed and lock the body scroll. On iOS focusing a field there scrolls the visual
    // viewport / layout viewport for a moment; an absolutely positioned dropdown (in a portal on body) is then
    // measured against a document that is not what the fixed field moves with and stays too low afterwards
    // (autoUpdate gets no scroll event for it). A fixed dropdown moves with the fixed Modal/Drawer, and Floating
    // UI corrects fixed positions for the visual viewport offset.
    Popover: Popover.extend({ defaultProps: { floatingStrategy: 'fixed' } }),
    Combobox: Combobox.extend({
      defaultProps: TOUCH
        ? {
            preventPositionChangeWhenVisible: false,
            // Mantine hides the list while the field counts as covered. iOS reports the field as covered
            // by the keyboard and may send no event after panning to it, so the list never came back.
            hideDetached: false,
            middlewares: {
              size: {
                padding: 10,
                // At least two options, even when there is hardly any space.
                apply: ({ availableHeight, elements }) =>
                  elements.floating.style.setProperty(
                    '--liste-platz',
                    `${Math.max(availableHeight - 10, 84)}px`,
                  ),
              },
            },
          }
        : {},
    }),
    Tabs: Tabs.extend({ styles: { tab: { minHeight: '2.625rem' } } }),
    // Segments are tapped on their label: 42px touch target (Mantine's md is ~33px).
    SegmentedControl: SegmentedControl.extend({
      styles: { label: { minHeight: '2.625rem', display: 'grid', placeItems: 'center' } },
    }),
    Switch: Switch.extend({
      styles: {
        body: { minHeight: '2.625rem', alignItems: 'center' },
        // Mantine's labelWrapper is a column flex box: `justifyContent` centers the label vertically.
        labelWrapper: { display: 'flex', justifyContent: 'center', minHeight: '2.625rem' },
      },
    }),
    Textarea: Textarea.extend({ defaultProps: { size: 'md', autoComplete: 'off' } }),
    FileInput: FileInput.extend({ defaultProps: { size: 'md' } }),
    // Selects are not free text: stop iOS from offering AutoFill suggestions above the keyboard.
    // No inputMode default: a non-searchable Select is readOnly and opens no keyboard anyway, a
    // searchable one needs it for typing.
    // No opening on (keyboard) focus: Enter then moves to the next field instead of picking the
    // highlighted option; a click or typing still opens the dropdown.
    Select: Select.extend({
      defaultProps: {
        size: 'md',
        autoComplete: 'off',
        openOnFocus: false,
        maxDropdownHeight: LISTEN_HOEHE,
      },
    }),
    Autocomplete: Autocomplete.extend({
      defaultProps: { size: 'md', maxDropdownHeight: LISTEN_HOEHE },
    }),
    NumberInput: NumberInput.extend({ defaultProps: { size: 'md' } }),
    // Like Select: no opening on focus (a dialog's autofocus would cover its buttons with the list);
    // a click, the chevron or typing opens it.
    MultiSelect: MultiSelect.extend({
      defaultProps: {
        size: 'md',
        autoComplete: 'off',
        openOnFocus: false,
        maxDropdownHeight: LISTEN_HOEHE,
      },
    }),
    TagsInput: TagsInput.extend({ defaultProps: { size: 'md', maxDropdownHeight: LISTEN_HOEHE } }),
    Checkbox: Checkbox.extend({ defaultProps: { size: 'md' } }),
    // md is 32px high: 42px touch target.
    Chip: Chip.extend({
      defaultProps: { size: 'md' },
      vars: () => ({ root: { '--chip-size': '2.625rem' } }),
    }),
  },
});
