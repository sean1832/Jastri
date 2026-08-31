using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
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
    private readonly ObservableCollection<ChoiceValueViewModel> _choices = [];
    private bool _continueUndoStep;
    private string _refusal = "";

    // A list holding an entry the panel cannot read is left alone, keyword and all, because a
    // write rebuilds the whole array and would drop that entry.
    private bool _choicesReadable = true;

    // The dropdown, and the x-widget value each entry writes. A plain text field carries
    // no keyword, so its slot is null. The separator waits until the form draws one.
    private static readonly string[] Widgets = ["Text", "Colour", "Path"];
    private static readonly string?[] WidgetKeywords = [null, "colour", "path"];
    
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

    /// <summary>True when the key of the field may be renamed or removed.</summary>
    /// <remarks>Wider than the shape rule, because an inferred schema names the data's own keys.</remarks>
    public bool CanEditKey => _form.CanEditKeyAt(Pointer);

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
        SyncChoices();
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
    /// <remarks>A colour picker and a path picker cannot hold a fixed list, so the list wins.</remarks>
    public bool ShowWidget => IsText && !HasChoices;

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

    /// <summary>True when the field holds text, so a fixed list of values can be set.</summary>
    public bool ShowChoices => IsText && _choicesReadable;

    /// <summary>The values the field offers, in schema order. Empty means a plain text field.</summary>
    public IReadOnlyList<ChoiceValueViewModel> Choices => _choices;

    /// <summary>True when the field holds one value, so a default can be typed.</summary>
    public bool ShowDefault =>
        (Read("type") is "string" or "number" or "integer" or "boolean") && !HasChoices;

    /// <summary>True when the default is picked from the value list rather than typed.</summary>
    public bool ShowDefaultChoice => _choices.Count > 0;

    /// <summary>The values the default can take. The first is empty, which means no default.</summary>
    public IReadOnlyList<string> DefaultChoices
    {
        get
        {
            List<string> values = [""];
            foreach (ChoiceValueViewModel choice in _choices)
            {
                values.Add(choice.Text);
            }
            return values;
        }
    }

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
    /// Adds a value to the end of the list.
    /// </summary>
    /// <remarks>The first value turns the field into a dropdown.</remarks>
    public void AddChoice()
    {
        _choices.Add(new ChoiceValueViewModel(this, FreeChoice()));
        CommitChoices();
    }

    /// <summary>
    /// Takes a value out of the list.
    /// </summary>
    /// <param name="choice">The value that leaves.</param>
    /// <remarks>The last value out turns the field back into a plain text field.</remarks>
    public void RemoveChoice(ChoiceValueViewModel choice)
    {
        if (!_choices.Remove(choice))
            return;
        CommitChoices();
    }

    /// <summary>Moves a value one place up the list.</summary>
    /// <param name="choice">The value that moves.</param>
    public void MoveChoiceUp(ChoiceValueViewModel choice)
    {
        MoveChoice(choice, -1);
    }

    /// <summary>Moves a value one place down the list.</summary>
    /// <param name="choice">The value that moves.</param>
    public void MoveChoiceDown(ChoiceValueViewModel choice)
    {
        MoveChoice(choice, 1);
    }

    /// <summary>
    /// Re-reads the schema. Called when the document changes.
    /// </summary>
    public void Refresh()
    {
        SyncChoices();
        RaisePropertyChanged(nameof(Label));
        RaisePropertyChanged(nameof(Description));
        RaisePropertyChanged(nameof(CanEditShape));
        RaisePropertyChanged(nameof(CanEditKey));
        RaisePropertyChanged(nameof(WidgetIndex));
        RaisePropertyChanged(nameof(ShowBounds));
        RaisePropertyChanged(nameof(Minimum));
        RaisePropertyChanged(nameof(Maximum));
        RaisePropertyChanged(nameof(MultipleOf));
        RaisePropertyChanged(nameof(IsInteger));
        RaisePropertyChanged(nameof(IsRequired));
        RaiseChoiceState();
    }

    // Gives a value a new name, or says why it cannot have one.
    internal bool TryRenameChoice(ChoiceValueViewModel choice, string text)
    {
        if (text.Length == 0)
            return Refuse("A value cannot be empty.");

        foreach (ChoiceValueViewModel other in _choices)
        {
            if (!ReferenceEquals(other, choice) && other.Text == text)
                return Refuse("Every value must differ.");
        }

        string previous = choice.Text;
        choice.SetText(text);
        if (WriteChoices())
        {
            RaiseChoiceState();
            return true;
        }

        choice.SetText(previous);
        return false;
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
    
    private bool IsText => Read("type") == "string";

    // A list the panel cannot read still rules out a second widget, because the field draws a
    // dropdown either way.
    private bool HasChoices => _choices.Count > 0 || !_choicesReadable;

    // Every list edit ends the same way, because a write rebuilds the whole array. A refused
    // write leaves the schema alone, so the rows are read back from it.
    private void CommitChoices()
    {
        if (!WriteChoices())
            SyncChoices();
        RaiseChoiceState();
    }

    private void MoveChoice(ChoiceValueViewModel choice, int offset)
    {
        int from = _choices.IndexOf(choice);
        if (from < 0)
            return;

        int to = from + offset;
        if (to < 0 || to >= _choices.Count)
            return;

        _choices.Move(from, to);
        CommitChoices();
    }

    // An empty list is written as an absent keyword, so add, remove and reorder are one call.
    private bool WriteChoices()
    {
        JsonArray? written = null;
        if (_choices.Count > 0)
        {
            written = new JsonArray();
            foreach (ChoiceValueViewModel choice in _choices)
            {
                // the node typed overload keeps the write off the generic path, which AOT refuses
                JsonNode? entry = JsonValue.Create(choice.Text);
                written.Add(entry);
            }
        }

        bool clearsDefault = DefaultLeavesList();

        using (_form.BeginBatch())
        {
            if (!_form.TryWriteSchema(SchemaPointer, "enum", written))
                return false;

            // one compound edit, so one undo takes back the list and the default together
            if (clearsDefault && !_form.TryWriteSchema(SchemaPointer, "default", null))
                return false;
        }

        Refusal = "";
        return true;
    }

    // A default nobody offers points at nothing. An empty list is a text field again, so a
    // default typed there still holds.
    private bool DefaultLeavesList()
    {
        if (_choices.Count == 0)
            return false;

        string start = Default;
        if (start.Length == 0)
            return false;

        foreach (ChoiceValueViewModel choice in _choices)
        {
            if (choice.Text == start)
                return false;
        }
        return true;
    }

    // The rows are rebuilt only when the values differ. A schema write rebuilds the form, so a
    // rebuild on every change would take the row being edited with it.
    private void SyncChoices()
    {
        List<string> values = ReadChoices(out _choicesReadable);
        if (ChoicesMatch(values))
            return;

        _choices.Clear();
        foreach (string value in values)
        {
            _choices.Add(new ChoiceValueViewModel(this, value));
        }
    }

    // Only a string names a choice, and only a string field carries one.
    private List<string> ReadChoices(out bool readable)
    {
        List<string> values = [];
        readable = true;
        if (!IsText)
            return values;

        string pointer = JsonPointer.Child(SchemaPointer, "enum");
        if (!JsonPointer.TryResolve(_form.SchemaRoot, pointer, out JsonNode? node))
            return values;

        if (node is not JsonArray list)
        {
            readable = false;
            return values;
        }

        foreach (JsonNode? entry in list)
        {
            if (entry is JsonValue value && value.TryGetValue(out string? text))
            {
                values.Add(text);
                continue;
            }

            readable = false;
            return [];
        }
        return values;
    }

    private bool ChoicesMatch(List<string> values)
    {
        if (values.Count != _choices.Count)
            return false;

        for (int index = 0; index < values.Count; index++)
        {
            if (_choices[index].Text != values[index])
                return false;
        }
        return true;
    }

    // A new row needs a value nobody uses, because two rows the same are not a choice.
    private string FreeChoice()
    {
        string value = "Value";
        int suffix = 2;
        while (IsChoiceTaken(value))
        {
            value = "Value" + suffix.ToString(CultureInfo.InvariantCulture);
            suffix++;
        }
        return value;
    }

    private bool IsChoiceTaken(string value)
    {
        foreach (ChoiceValueViewModel choice in _choices)
        {
            if (choice.Text == value)
                return true;
        }
        return false;
    }

    // The widget dropdown, the default and the list itself all turn on whether the list holds
    // values, so they move together.
    private void RaiseChoiceState()
    {
        RaisePropertyChanged(nameof(ShowChoices));
        RaisePropertyChanged(nameof(ShowWidget));
        RaisePropertyChanged(nameof(ShowDefault));
        RaisePropertyChanged(nameof(ShowDefaultChoice));
        RaisePropertyChanged(nameof(DefaultChoices));
        RaisePropertyChanged(nameof(Default));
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

/// <summary>
/// One value a choice field offers.
/// </summary>
/// <remarks>The panel holds the rules, so the row only carries the text and asks to change it.</remarks>
public sealed class ChoiceValueViewModel : ViewModelBase
{
    private readonly FieldSettingsViewModel _settings;
    private string _text;

    internal ChoiceValueViewModel(FieldSettingsViewModel settings, string text)
    {
        _settings = settings;
        _text = text;
    }

    /// <summary>The value the dropdown offers.</summary>
    public string Text
    {
        get => _text;
        set
        {
            if (_text == value)
                return;

            // A refused value puts the old text back in the box.
            if (!_settings.TryRenameChoice(this, value))
                RaisePropertyChanged();
        }
    }

    // Set once the write is settled, so a refused write never shows in the row.
    internal void SetText(string text)
    {
        _text = text;
        RaisePropertyChanged(nameof(Text));
    }
}
