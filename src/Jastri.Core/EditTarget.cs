namespace Jastri.Core;

/// <summary>
/// Specifies whether a document editing operation targets the JSON data or its schema.
/// </summary>
public enum EditTarget
{
    /// <summary>
    /// The JSON content the editor fills in.
    /// </summary>
    Data,

    /// <summary>
    /// The schema that describes the form.
    /// </summary>
    Schema
}