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

    /// <summary>
    /// Re-reads the schema. Called when the document changes.
    /// </summary>
    public void Refresh()
    {
        RaisePropertyChanged(nameof(Label));
        RaisePropertyChanged(nameof(Description));
        RaisePropertyChanged(nameof(CanEditShape));
    }

    // ----------------HELPERS----------------

    private string Read(string keyword)
    {
        string pointer = JsonPointer.Child(SchemaPointer, keyword);
        if (!JsonPointer.TryResolve(_form.SchemaRoot, pointer, out JsonNode? node))
            return "";
        if (node is JsonValue value && value.TryGetValue(out string? text))
            return text;
        return "";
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
