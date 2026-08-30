using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>
/// The authoring settings for one field. Reads and writes the schema, never the data.
/// </summary>
public sealed class FieldSettingsViewModel : ViewModelBase
{
    private readonly DocumentViewModel _form;
    private readonly string _key;
    private bool _continueUndoStep;
    private string _refusal = "";

    // The dropdown, and the x-widget value each entry writes. A single line field carries
    // no keyword, so its slot is null. The separator waits until the form draws one.
    private static readonly string[] Widgets = ["Single line", "Multi-line", "Colour", "Path"];
    private static readonly string?[] WidgetKeywords = [null, "text", "colour", "path"];
    
    /// <summary>
    /// True when the field holds a number, so bounds can be set.
    /// </summary>
    public bool ShowBounds => Read("type") is "number" or "integer";

    /// <summary>The JSON Pointer of the field in the data.</summary>
    public string Pointer { get; }

    /// <summary>The JSON Pointer of the field in the schema.</summary>
    public string SchemaPointer { get; }

    /// <summary>The key the field has in its parent object.</summary>
    /// <remarks>A rename rewrites the file, so readers outside Jastri depend on this.</remarks>
    public string Key
    {
        get => _key;
        set
        {
            if (_key == value)
                return;

            // A rename replaces this panel with one for the new key, so nothing here is updated.
            // A refused rename puts the old key back in the box.
            if (!_form.RenameField(value))
                RaisePropertyChanged();
        }
    }

    /// <summary>Why the last setting was refused. Empty when nothing was refused.</summary>
    public string Refusal
    {
        get => _refusal;
        private set
        {
            if (_refusal == value)
                return;
            _refusal = value;
            RaisePropertyChanged();
            RaisePropertyChanged(nameof(HasRefusal));
        }
    }

    /// <summary>True when a refusal is on screen.</summary>
    public bool HasRefusal => _refusal.Length > 0;

    /// <summary>True when the mode allows the shape of the field to change.</summary>
    public bool CanEditShape => _form.IsDesignMode;

    /// <summary>
    /// Creates the settings for one field.
    /// </summary>
    /// <param name="form">The form the settings write through, which holds the mode rule.</param>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <param name="schemaPointer">The JSON Pointer of the field in the schema.</param>
    /// <param name="key">The key the field has in its parent object.</param>
    public FieldSettingsViewModel(DocumentViewModel form, string pointer, string schemaPointer, string key)
    {
        _form = form;
        Pointer = pointer;
        SchemaPointer = schemaPointer;
        _key = key;
    }

    /// <summary>The caption shown above the field. Empty means the form falls back to the key.</summary>
    public string Label
    {
        get => Read("title");
        set
        {
            if (Label == value)
                return;
            Write("title", value);
        }
    }

    /// <summary>The hint shown beside the caption. Empty means no hint.</summary>
    public string Description
    {
        get => Read("description");
        set
        {
            if (Description == value)
                return;
            Write("description", value);
        }
    }

    /// <summary>The widget names the dropdown offers.</summary>
    public IReadOnlyList<string> WidgetChoices => Widgets;

    /// <summary>True when the kind of the field has more than one widget.</summary>
    public bool ShowWidget => Read("type") == "string";

    /// <summary>The picked widget, as a slot in WidgetChoices.</summary>
    public int WidgetIndex
    {
        get
        {
            string? keyword = ReadOrNull("x-widget");
            int found = Array.IndexOf(WidgetKeywords, keyword);
            if (found < 0)
                return 0;
            return found;
        }
        set
        {
            if (value < 0 || value >= WidgetKeywords.Length || value == WidgetIndex)
                return;

            string? keyword = WidgetKeywords[value];
            JsonNode? written = null;
            if (keyword is not null)
                written = JsonValue.Create(keyword);

            // A refused write puts the old pick back in the box.
            if (!_form.TryWriteSchema(SchemaPointer, "x-widget", written))
                RaisePropertyChanged();
        }
    }

    /// <summary>True when the field holds one value, so a default can be typed.</summary>
    public bool ShowDefault => Read("type") is "string" or "number" or "integer" or "boolean";

    /// <summary>The value the field starts with. Empty means no default.</summary>
    public string Default
    {
        get
        {
            string pointer = JsonPointer.Child(SchemaPointer, "default");
            if (!JsonPointer.TryResolve(_form.SchemaRoot, pointer, out JsonNode? node))
                return "";
            if (node is not JsonValue value)
                return "";
            if (value.TryGetValue(out string? text))
                return text;
            return value.ToJsonString();
        }
        set
        {
            if (Default == value)
                return;
            if (!TryParseDefault(value, out JsonNode? written))
            {
                Refuse(DefaultRefusal());
                RaisePropertyChanged();
                return;
            }
            if (!_form.TryWriteSchema(SchemaPointer, "default", written))
            {
                RaisePropertyChanged();
                return;
            }
            Refusal = "";
        }
    }
    
    /// <summary>The smallest value the field allows. Empty means no bound.</summary>
    public string Minimum
    {
        get => ReadBoundText("minimum");
        set
        {
            if (Minimum == value)
                return;

            // A refused bound puts the old text back in the box.
            if (!TryWriteBound("minimum", value))
                RaisePropertyChanged();
        }
    }

    /// <summary>The largest value the field allows. Empty means no bound.</summary>
    public string Maximum
    {
        get => ReadBoundText("maximum");
        set
        {
            if (Maximum == value)
                return;
            if (!TryWriteBound("maximum", value))
                RaisePropertyChanged();
        }
    }
    
    /// <summary>The amount one spinner click adds. Empty means one.</summary>
    public string MultipleOf
    {
        get => ReadBoundText("multipleOf");
        set
        {
            if (MultipleOf == value)
                return;
            if (!TryWriteBound("multipleOf", value))
                RaisePropertyChanged();
        }
    }

    /// <summary>True when the field holds whole numbers only.</summary>
    public bool IsInteger
    {
        get => Read("type") == "integer";
        set
        {
            if (IsInteger == value)
                return;

            // A refused switch puts the old state back in the box.
            if (!TryWriteType(value))
                RaisePropertyChanged();
        }
    }

    /// <summary>True when the file must hold this key.</summary>
    public bool IsRequired
    {
        get
        {
            string pointer = JsonPointer.Parent(JsonPointer.Parent(SchemaPointer)) + "/required";
            if (!JsonPointer.TryResolve(_form.SchemaRoot, pointer, out JsonNode? node))
                return false;
            if (node is not JsonArray list)
                return false;
            foreach (JsonNode? entry in list)
            {
                if (entry is JsonValue name && name.TryGetValue(out string? text) && text == _key)
                    return true;
            }
            return false;
        }
        set
        {
            if (IsRequired == value)
                return;
            if (!_form.TrySetRequired(SchemaPointer, _key, value))
                RaisePropertyChanged();
        }
    }

    /// <summary>
    /// Re-reads the schema. Called when the document changes.
    /// </summary>
    public void Refresh()
    {
        RaisePropertyChanged(nameof(Label));
        RaisePropertyChanged(nameof(Description));
        RaisePropertyChanged(nameof(CanEditShape));
        RaisePropertyChanged(nameof(ShowWidget));
        RaisePropertyChanged(nameof(WidgetIndex));
        RaisePropertyChanged(nameof(ShowDefault));
        RaisePropertyChanged(nameof(Default));
        RaisePropertyChanged(nameof(ShowBounds));
        RaisePropertyChanged(nameof(Minimum));
        RaisePropertyChanged(nameof(Maximum));
        RaisePropertyChanged(nameof(MultipleOf));
        RaisePropertyChanged(nameof(IsInteger));
        RaisePropertyChanged(nameof(IsRequired));
    }

    // ----------------HELPERS----------------

    private string Read(string keyword)
    {
        return ReadOrNull(keyword) ?? "";
    }

    // An absent keyword and an empty one differ, so the widget box can tell them apart.
    private string? ReadOrNull(string keyword)
    {
        string pointer = JsonPointer.Child(SchemaPointer, keyword);
        if (!JsonPointer.TryResolve(_form.SchemaRoot, pointer, out JsonNode? node))
            return null;
        if (node is JsonValue value && value.TryGetValue(out string? text))
            return text;
        return null;
    }

    // A default must read back as the type the field holds, or every new file starts broken.
    private bool TryParseDefault(string text, out JsonNode? written)
    {
        written = null;
        if (text.Length == 0)
            return true;

        switch (Read("type"))
        {
            case "number":
                if (!double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out double number))
                    return false;
                written = JsonValue.Create(number);
                return true;
            case "integer":
                if (!long.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out long whole))
                    return false;
                written = JsonValue.Create(whole);
                return true;
            case "boolean":
                if (!bool.TryParse(text, out bool flag))
                    return false;
                written = JsonValue.Create(flag);
                return true;
            default:
                written = JsonValue.Create(text);
                return true;
        }
    }
    
    // A bound loaded from a file is backed by a JsonElement, and one this panel wrote is
    // backed by a long, so both are tried.
    private double? ReadBound(string keyword)
    {
        string pointer = JsonPointer.Child(SchemaPointer, keyword);
        if (!JsonPointer.TryResolve(_form.SchemaRoot, pointer, out JsonNode? node))
            return null;
        if (node is not JsonValue value)
            return null;
        if (value.TryGetValue(out double number))
            return number;
        if (value.TryGetValue(out long whole))
            return whole;
        return null;
    }
    
    private string ReadBoundText(string keyword)
    {
        if (ReadBound(keyword) is not { } number)
            return "";
        return number.ToString(CultureInfo.InvariantCulture);
    }
    
    // An empty box drops the keyword. Text the type cannot read, and a pair that cannot both
    // hold, are refused.
    private bool TryWriteBound(string keyword, string text)
    {
        bool integer = Read("type") == "integer";
        bool widen = false;

        JsonNode? written = null;
        double? bound = null;

        if (text.Length > 0)
        {
            if (!double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out double number))
            {
                if (integer)
                    return Refuse("Type a whole number, or leave the box empty.");
                return Refuse("Type a number, or leave the box empty.");
            }

            bound = number;
            written = JsonValue.Create(number);

            if (integer && IsFraction(number))
            {
                // A fractional step and a whole-number field cannot both hold, so the step
                // wins and the type widens with it. A bound is refused instead, because a
                // fractional bound and a whole-number field can both hold.
                if (keyword != "multipleOf")
                    return Refuse("Type a whole number, or leave the box empty.");
                widen = true;
            }

            if (integer && !widen)
            {
                if (!long.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out long whole))
                    return Refuse("Type a whole number, or leave the box empty.");
                written = JsonValue.Create(whole);
            }
        }

        if (BoundClash(keyword, bound) is { } clash)
            return Refuse(clash);

        if (!widen)
        {
            if (!_form.TryWriteSchema(SchemaPointer, keyword, written))
                return false;

            Refusal = "";
            return true;
        }

        using (_form.BeginBatch())
        {
            if (!_form.TryWriteSchema(SchemaPointer, "type", JsonValue.Create("number")))
                return false;
            if (!_form.TryWriteSchema(SchemaPointer, keyword, written))
                return false;
        }

        Refusal = "";
        return true;
    }

    // Names the setting a bound would contradict, or null when it fits.
    private string? BoundClash(string keyword, double? bound)
    {
        if (bound is not { } number)
            return null;
        if (keyword == "multipleOf" && number <= 0)
            return "A step must be above zero.";
        if (keyword == "minimum" && ReadBound("maximum") is { } ceiling && number > ceiling)
            return "The minimum cannot be above the maximum.";
        if (keyword == "maximum" && ReadBound("minimum") is { } floor && number < floor)
            return "The maximum cannot be below the minimum.";
        return null;
    }

    // A whole-number field cannot hold a fractional step or default, so the switch pulls them
    // onto whole numbers rather than refusing. One compound edit, so one undo takes back the
    // type and the rounding together.
    private bool TryWriteType(bool integer)
    {
        string name = "number";
        if (integer)
            name = "integer";

        using (_form.BeginBatch())
        {
            if (!_form.TryWriteSchema(SchemaPointer, "type", JsonValue.Create(name)))
                return false;
            if (integer)
                RoundToWhole();
        }

        Refusal = "";
        return true;
    }

    // Pulls the step and the default onto whole numbers. A bound is left alone, because a
    // minimum of 0.5 and a whole-number field can both hold.
    private void RoundToWhole()
    {
        if (ReadBound("multipleOf") is { } step && IsFraction(step))
        {
            long rounded = (long)Math.Round(step, MidpointRounding.AwayFromZero);

            // a step of zero draws no arrows, so a fraction below a half still steps by one
            if (rounded < 1)
                rounded = 1;
            _form.TryWriteSchema(SchemaPointer, "multipleOf", JsonValue.Create(rounded));
        }

        if (ReadBound("default") is { } start && IsFraction(start))
        {
            long rounded = (long)Math.Round(start, MidpointRounding.AwayFromZero);
            _form.TryWriteSchema(SchemaPointer, "default", JsonValue.Create(rounded));
        }
    }

    // The tolerance the validator uses for the same test.
    private static bool IsFraction(double number)
    {
        return Math.Abs(number - Math.Floor(number)) > 1e-6;
    }

    // A refused setting says why beside the boxes, because a box that silently snaps back
    // reads as broken. The status bar is far from where the author is looking.
    private bool Refuse(string message)
    {
        Refusal = message;
        return false;
    }

    // Names what the default box will take.
    private string DefaultRefusal()
    {
        switch (Read("type"))
        {
            case "integer":
                return "The default must be a whole number.";
            case "number":
                return "The default must be a number.";
            case "boolean":
                return "The default must be true or false.";
            default:
                return "The default cannot be read.";
        }
    }

    // An empty box drops the keyword, so the author's schema file gains nothing it did not need.
    private void Write(string keyword, string text)
    {
        if (text.Length == 0)
        {
            _form.TryWriteSchema(SchemaPointer, keyword, null);
            _continueUndoStep = false;
            return;
        }

        UndoStep step = UndoStep.New;
        if (_continueUndoStep)
            step = UndoStep.Same;
        _form.TryWriteSchema(SchemaPointer, keyword, JsonValue.Create(text), step);

        // a trailing space ends the word, so the next keystroke starts a new step
        _continueUndoStep = !char.IsWhiteSpace(text[^1]);
    }
}
