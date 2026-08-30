using System.Collections.Generic;
using System.Globalization;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>
/// Human names for the steps of a JSON Pointer, used by the crumbs and the problems list.
/// </summary>
internal sealed class PointerLabels
{
    private readonly Document _document;

    /// <summary>
    /// Binds the labels to one document.
    /// </summary>
    /// <param name="document">The document to read.</param>
    public PointerLabels(Document document)
    {
        _document = document;
    }

    /// <summary>
    /// The name of one list row.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the row.</param>
    /// <param name="index">The place of the row, used when no text names it.</param>
    /// <remarks>A row is named by its first text value, the same rule the list bars use.</remarks>
    public string Row(string pointer, int index)
    {
        FieldSchema? schema = _document.FindSchema(pointer);
        if (schema is not null && JsonPointer.Resolve(_document.Root, pointer) is JsonObject row)
        {
            foreach (FieldSchema child in schema.Children)
            {
                if (child.Kind != FieldKind.String)
                    continue;
                if (row[child.Key] is JsonValue value && value.TryGetValue(out string? text) && text.Length > 0)
                    return text;
                break;   // only the first text field names a row
            }
        }
        return "#" + index.ToString(CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// Names every step of a pointer, oldest first.
    /// </summary>
    /// <param name="pointer">The JSON Pointer to name.</param>
    /// <remarks>A schema label names a key, and a row name names a list index.</remarks>
    public List<string> Trail(string pointer)
    {
        List<string> labels = [];
        FieldSchema? schema = _document.Schema;
        string walked = "";

        foreach (string segment in JsonPointer.Parse(pointer))
        {
            bool isRow = schema?.Kind == FieldKind.Array;
            walked = walked + "/" + JsonPointer.Escape(segment);
            schema = _document.FindSchema(walked);

            if (isRow)
            {
                int.TryParse(segment, NumberStyles.None, CultureInfo.InvariantCulture, out int index);
                labels.Add(Row(walked, index));
                continue;
            }

            if (schema is not null && schema.Label.Length > 0)
                labels.Add(schema.Label);
            else
                labels.Add(segment);
        }
        return labels;
    }
}
