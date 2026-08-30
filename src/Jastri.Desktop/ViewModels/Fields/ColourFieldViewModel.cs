using System;
using System.Text.Json.Nodes;
using Avalonia.Media;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels.Fields;

public sealed class ColourFieldViewModel : FieldViewModel
{
    private string? _pendingText;
    private string? _colourError;
    
    /// <summary>
    /// True when the typed colour cannot be read.
    /// </summary>
    public bool HasColourError => _colourError is not null;

    /// <summary>
    /// Creates a colour field bound to one pointer.
    /// </summary>
    /// <param name="document">The document the field reads and writes.</param>
    /// <param name="schema">The rules for this field.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    public ColourFieldViewModel(Document document, FieldSchema schema, string pointer)
        : base(document, schema, pointer)
    {
    }
    
    /// <summary>
    /// The hex code in the box, or an empty string when the data holds no text.
    /// </summary>
    public string Text
    {
        get
        {
            if (_pendingText is not null)
                return _pendingText;

            JsonNode? node = JsonPointer.Resolve(Document.Root, Pointer);
            if (node is JsonValue value && value.TryGetValue(out string? text))
                return text;
            return "";
        }
        set
        {
            string typed = value.Trim();
            if (!TryReadColour(typed, out Color colour))
            {
                // hold the bad text so the user can correct it, and say what is wrong
                _pendingText = typed;
                ColourError = "Colour must be a hex code like #3B82F6 or #3B82F680.";
                return;
            }

            _pendingText = null;
            ColourError = null;

            string hex = ToHex(colour);
            if (Text == hex)
                return;
            Write(hex);
        }
    }
    
    /// <summary>
    /// The paint for the swatch, or a see through brush when the text cannot be read.
    /// </summary>
    public IBrush Swatch
    {
        get
        {
            if (!TryReadColour(Text, out Color colour))
                return Brushes.Transparent;
            return new SolidColorBrush(colour);
        }
    }
    
    /// <summary>
    /// The colour the picker shows and sets, or black when the text cannot be read.
    /// </summary>
    public Color Colour
    {
        get
        {
            if (!TryReadColour(Text, out Color colour))
                return Colors.Black;
            return colour;
        }
        set
        {
            string hex = ToHex(value);
            if (Text == hex)
                return;

            _pendingText = null;
            ColourError = null;
            // a drag across the spectrum fires on every pixel, so the whole drag stays one undo step
            Write(hex, UndoStep.Same);
        }
    }
    
    /// <summary>
    /// The reason the typed colour cannot be read, or null when it can.
    /// </summary>
    public string? ColourError
    {
        get => _colourError;
        private set
        {
            if (_colourError == value)
                return;
            _colourError = value;
            RaisePropertyChanged();
            RaisePropertyChanged(nameof(HasColourError));
        }
    }
    
    /// <inheritdoc/>
    public override void RefreshValue()
    {
        // the data changed underneath, so half typed text is stale
        _pendingText = null;
        ColourError = null;
        RaisePropertyChanged(nameof(Text));
        RaisePropertyChanged(nameof(Swatch));
        RaisePropertyChanged(nameof(Colour));
    }
    
    
    // Avalonia reads an 8 digit hex as #AARRGGBB, but CSS writes #RRGGBBAA. This field is CSS,
    // so hex is read here and Avalonia is left to handle names like "red".
    private static bool TryReadColour(string text, out Color colour)
    {
        colour = default;
        if (text.Length == 0)
            return false;
        if (text[0] != '#')
            return Color.TryParse(text, out colour);

        ReadOnlySpan<char> digits = text.AsSpan(1);
        byte alpha = 0xFF;

        // the short forms double each digit, so #ABC is #AABBCC
        if (digits.Length is 3 or 4)
        {
            if (!TryReadDigit(digits[0], out int shortRed))
                return false;
            if (!TryReadDigit(digits[1], out int shortGreen))
                return false;
            if (!TryReadDigit(digits[2], out int shortBlue))
                return false;
            if (digits.Length == 4)
            {
                if (!TryReadDigit(digits[3], out int shortAlpha))
                    return false;
                alpha = (byte)(shortAlpha * 17);
            }
            colour = Color.FromArgb(alpha, (byte)(shortRed * 17), (byte)(shortGreen * 17), (byte)(shortBlue * 17));
            return true;
        }

        if (digits.Length is 6 or 8)
        {
            if (!TryReadPair(digits[..2], out byte red))
                return false;
            if (!TryReadPair(digits.Slice(2, 2), out byte green))
                return false;
            if (!TryReadPair(digits.Slice(4, 2), out byte blue))
                return false;
            if (digits.Length == 8 && !TryReadPair(digits.Slice(6, 2), out alpha))
                return false;
            colour = Color.FromArgb(alpha, red, green, blue);
            return true;
        }

        return false;
    }

    private static bool TryReadPair(ReadOnlySpan<char> digits, out byte value)
    {
        value = 0;
        if (!TryReadDigit(digits[0], out int high))
            return false;
        if (!TryReadDigit(digits[1], out int low))
            return false;
        value = (byte)(high * 16 + low);
        return true;
    }

    // One hex digit as a number, or false when the character is not a hex digit.
    private static bool TryReadDigit(char digit, out int value)
    {
        if (digit is >= '0' and <= '9')
        {
            value = digit - '0';
            return true;
        }
        if (digit is >= 'a' and <= 'f')
        {
            value = digit - 'a' + 10;
            return true;
        }
        if (digit is >= 'A' and <= 'F')
        {
            value = digit - 'A' + 10;
            return true;
        }
        value = 0;
        return false;
    }

    // An opaque colour writes 6 digits, so alpha only shows up when it matters.
    private static string ToHex(Color colour)
    {
        if (colour.A == 0xFF)
            return $"#{colour.R:X2}{colour.G:X2}{colour.B:X2}";
        return $"#{colour.R:X2}{colour.G:X2}{colour.B:X2}{colour.A:X2}";
    }
}