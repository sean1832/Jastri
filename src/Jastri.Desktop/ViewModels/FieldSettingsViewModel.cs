using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>
/// The authoring settings for one field. Reads and writes the schema, never the data.
/// </summary>
public sealed class FieldSettingsViewModel : ViewModelBase
{
    private readonly Document _document;
    private bool _continueUndoStep;

    /// <summary>The JSON Pointer of the field in the data.</summary>
    public string Pointer { get; }

    /// <summary>The JSON Pointer of the field in the schema.</summary>
    public string SchemaPointer { get; }

    /// <summary>The key the field has in its parent object.</summary>
    public string Key { get; }

    /// <summary>
    /// Creates the settings for one field.
    /// </summary>
    /// <param name="document">The document the settings write to.</param>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <param name="schemaPointer">The JSON Pointer of the field in the schema.</param>
    /// <param name="key">The key the field has in its parent object.</param>
    public FieldSettingsViewModel(Document document, string pointer, string schemaPointer, string key)
    {
        _document = document;
        Pointer = pointer;
        SchemaPointer = schemaPointer;
        Key = key;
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

    /// <summary>
    /// Re-reads the schema. Called when the document changes.
    /// </summary>
    public void Refresh()
    {
        RaisePropertyChanged(nameof(Label));
        RaisePropertyChanged(nameof(Description));
    }

    // ----------------HELPERS----------------

    private string Read(string keyword)
    {
        string pointer = JsonPointer.Child(SchemaPointer, keyword);
        if (!JsonPointer.TryResolve(_document.SchemaRoot, pointer, out JsonNode? node))
            return "";
        if (node is JsonValue value && value.TryGetValue(out string? text))
            return text;
        return "";
    }

    // An empty box drops the keyword, so the author's schema file gains nothing it did not need.
    private void Write(string keyword, string text)
    {
        string pointer = JsonPointer.Child(SchemaPointer, keyword);
        bool present = JsonPointer.TryResolve(_document.SchemaRoot, pointer, out _);

        if (text.Length == 0)
        {
            if (present)
                _document.Remove(pointer, EditTarget.Schema);
            _continueUndoStep = false;
            return;
        }

        if (present)
        {
            UndoStep step = UndoStep.New;
            if (_continueUndoStep)
                step = UndoStep.Same;
            _document.Set(pointer, JsonValue.Create(text), EditTarget.Schema, step);
        }
        else
        {
            _document.Insert(pointer, JsonValue.Create(text), EditTarget.Schema);
        }

        // a trailing space ends the word, so the next keystroke starts a new step
        _continueUndoStep = !char.IsWhiteSpace(text[^1]);
    }
}
