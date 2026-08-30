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

    // The dropdown, and the x-widget value each entry writes. A single line field carries
    // no keyword, so its slot is null. The separator waits until the form draws one.
    private static readonly string[] Widgets = ["Single line", "Multi-line", "Colour", "Path"];
    private static readonly string?[] WidgetKeywords = [null, "text", "colour", "path"];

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
                RaisePropertyChanged();
                return;
            }
            if (!_form.TryWriteSchema(SchemaPointer, "default", written))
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
