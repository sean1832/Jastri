using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>
/// The name one list row shows.
/// </summary>
/// <remarks>The bars, the crumbs and the problem rows read it here, so they cannot drift apart.</remarks>
internal static class RowLabel
{
    /// <summary>
    /// Names one row of a list.
    /// </summary>
    /// <param name="document">The document the row sits in.</param>
    /// <param name="rowPointer">The JSON Pointer of the row.</param>
    /// <returns>The name, or null when nothing in the row names it.</returns>
    /// <remarks>The list names the key, or the first text field does. An empty value never names a row.</remarks>
    public static string? Of(Document document, string rowPointer)
    {
        if (JsonPointer.Resolve(document.Root, rowPointer) is not JsonObject row)
            return null;

        // a loose list says nothing about its rows, so the row is read from its own value,
        // the way the list reads it
        FieldSchema rowSchema = document.FindSchema(rowPointer) ?? Document.Describe(row);

        string? key = ListNamedKey(document, rowPointer, row) ?? NamedKey(rowSchema) ?? FirstTextKey(rowSchema);
        if (key is null)
            return null;

        if (row[key] is JsonValue value && value.TryGetValue(out string? text) && text.Length > 0)
            return text;
        return null;
    }

    // The key the list names, or null when it names none this row can show. The rule sits on
    // the list node, which every schema holds, so rows free to differ still read it.
    private static string? ListNamedKey(Document document, string rowPointer, JsonObject row)
    {
        FieldSchema? list = document.FindSchema(JsonPointer.Parent(rowPointer));
        if (list?.RowLabelKey is not { } key)
            return null;

        if (row[key] is JsonValue value && value.TryGetValue(out string? _))
            return key;
        return null;
    }

    // The key the row shape names, or null when it names none this row has. A keyword left
    // pointing at a key the row lost reads as absent, so the guess takes over.
    private static string? NamedKey(FieldSchema rowSchema)
    {
        if (rowSchema.RowLabelKey is not { } key)
            return null;

        foreach (FieldSchema child in rowSchema.Children)
        {
            if (child.Key == key && CanName(child))
                return key;
        }
        return null;
    }

    // Only the first text field names a row.
    private static string? FirstTextKey(FieldSchema rowSchema)
    {
        foreach (FieldSchema child in rowSchema.Children)
        {
            if (CanName(child))
                return child.Key;
        }
        return null;
    }

    // Only a string labels a row. A separator is a rule in the form rather than a value, and a
    // pinned key holds the same word on every row of its branch, which tells no two rows apart.
    private static bool CanName(FieldSchema child)
    {
        return child.Kind == FieldKind.String && !child.IsSeparator && child.TagValue is null;
    }
}
