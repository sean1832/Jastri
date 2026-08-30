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
    /// <remarks>Named by the same helper the list bars use, so a crumb and a bar read alike.</remarks>
    public string Row(string pointer, int index)
    {
        if (RowLabel.Of(_document, pointer) is { } name)
            return name;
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
