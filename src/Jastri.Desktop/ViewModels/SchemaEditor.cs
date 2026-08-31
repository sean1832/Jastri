using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>
/// Pointer lookups and key edits on one document, mirrored across the schema and every row.
/// </summary>
/// <remarks>
/// Holds no view state. The caller owns the mode rule, the selection, and the refusal message.
/// </remarks>
internal sealed class SchemaEditor
{
    private readonly Document _document;

    /// <summary>
    /// Binds the editor to one document.
    /// </summary>
    /// <param name="document">The document to edit.</param>
    public SchemaEditor(Document document)
    {
        _document = document;
    }
    
    /// <summary>
    /// Adds or drops a key in the required list of an object.
    /// </summary>
    /// <param name="objectSchemaPointer">The JSON Pointer of the object in the schema.</param>
    /// <param name="key">The key the rule names.</param>
    /// <param name="required">True to add the rule, false to drop it.</param>
    /// <remarks>The last key out takes the list with it, so the schema keeps no empty keyword.</remarks>
    public void SetRequired(string objectSchemaPointer, string key, bool required)
    {
        string requiredPointer = objectSchemaPointer + "/required";
        JsonPointer.TryResolve(_document.SchemaRoot, requiredPointer, out JsonNode? node);
        JsonArray? list = node as JsonArray;

        int found = -1;
        if (list is not null)
        {
            for (int index = 0; index < list.Count; index++)
            {
                if (list[index] is JsonValue name && name.TryGetValue(out string? text) && text == key)
                {
                    found = index;
                    break;
                }
            }
        }
        
        if (required)
        {
            if (found >= 0)
                return;
            if (list is null)
                _document.Insert(requiredPointer, new JsonArray(), EditTarget.Schema);
            _document.Insert(requiredPointer + "/-", JsonValue.Create(key), EditTarget.Schema);
            return;
        }

        if (found < 0)
            return;
        bool wasTheOnlyOne = list!.Count == 1;
        _document.Remove(
            JsonPointer.Child(requiredPointer, found.ToString(CultureInfo.InvariantCulture)),
            EditTarget.Schema);
        if (wasTheOnlyOne)
            _document.Remove(requiredPointer, EditTarget.Schema);
    }
    
    /// <summary>
    /// Names the schema node behind a data pointer.
    /// </summary>
    /// <param name="dataPointer">The JSON Pointer of the value in the data.</param>
    /// <param name="schemaPointer">The JSON Pointer of the field in the schema.</param>
    /// <returns>True when the pointer ends on an object key the schema names.</returns>
    /// <remarks>An object step is a property, an array step is the one item schema every row shares.</remarks>
    public bool TrySchemaPointer(string dataPointer, out string schemaPointer)
    {
        return TrySchemaPointer(dataPointer, out schemaPointer, out bool endsOnKey) && endsOnKey;
    }

    /// <summary>
    /// Names the schema node of one object in the data.
    /// </summary>
    /// <param name="dataPointer">The JSON Pointer of the object in the data.</param>
    /// <param name="schemaPointer">The JSON Pointer of the object in the schema, empty at the root.</param>
    /// <returns>True when the pointer names an object.</returns>
    /// <remarks>A block list row resolves to its item template.</remarks>
    public bool TryContainerSchemaPointer(string dataPointer, out string schemaPointer)
    {
        schemaPointer = "";
        FieldSchema? container = _document.FindSchema(dataPointer);
        if (container is null || container.Kind != FieldKind.Object)
            return false;
        if (dataPointer.Length == 0)
            return true;
        return TrySchemaPointer(dataPointer, out schemaPointer, out _);
    }

    /// <summary>
    /// Names the schema node of one list in the data.
    /// </summary>
    /// <param name="dataPointer">The JSON Pointer of the array in the data.</param>
    /// <param name="schemaPointer">The JSON Pointer of the array in the schema.</param>
    /// <returns>True when the pointer names an array the schema reaches.</returns>
    public bool TryListSchemaPointer(string dataPointer, out string schemaPointer)
    {
        schemaPointer = "";
        if (_document.FindSchema(dataPointer)?.Kind != FieldKind.Array)
            return false;
        return TrySchemaPointer(dataPointer, out schemaPointer, out _);
    }

    /// <summary>
    /// The object a drop into a container lands in.
    /// </summary>
    /// <param name="toPointer">The JSON Pointer of the container the drop landed on.</param>
    /// <remarks>Every row shares one template, so a drop into a block list lands in the row template.</remarks>
    public string IntoContainer(string toPointer)
    {
        FieldSchema? schema = _document.FindSchema(toPointer);
        if (schema?.Kind == FieldKind.Array && schema.Items?.Kind == FieldKind.Object)
            return JsonPointer.Child(toPointer, "0");
        return toPointer;
    }

    /// <summary>
    /// Every place in the data one container pointer stands for.
    /// </summary>
    /// <param name="containerPointer">The JSON Pointer of the container in the data.</param>
    /// <remarks>A field inside a repeated row exists once per row, so a shape edit must touch every row.</remarks>
    public List<string> Containers(string containerPointer)
    {
        List<string> pointers = [""];
        foreach (string segment in JsonPointer.Parse(containerPointer))
        {
            List<string> next = [];
            foreach (string pointer in pointers)
            {
                if (!JsonPointer.TryResolve(_document.Root, pointer, out JsonNode? node))
                    continue;
                if (node is JsonArray rows)
                {
                    FieldSchema? items = _document.FindSchema(pointer)?.Items;

                    // a loose list shares no shape between its rows, so an edit reaches the one row
                    if (items is null)
                    {
                        next.Add(JsonPointer.Child(pointer, segment));
                        continue;
                    }

                    // a tagged list shares one shape per branch, so an edit reaches that branch.
                    // a row whose tag names no branch shares with nobody.
                    FieldSchema? branch = null;
                    if (items.TagKey is not null)
                    {
                        JsonPointer.TryResolve(_document.Root, JsonPointer.Child(pointer, segment), out JsonNode? row);
                        branch = items.FindBranch(row);
                        if (branch is null)
                        {
                            next.Add(JsonPointer.Child(pointer, segment));
                            continue;
                        }
                    }

                    for (int index = 0; index < rows.Count; index++)
                    {
                        if (branch is not null && !ReferenceEquals(items.FindBranch(rows[index]), branch))
                            continue;
                        next.Add(JsonPointer.Child(pointer, index.ToString(CultureInfo.InvariantCulture)));
                    }
                    continue;
                }
                next.Add(JsonPointer.Child(pointer, segment));
            }
            pointers = next;
        }
        return pointers;
    }

    /// <summary>
    /// The row a container sits in, empty when no list is above it.
    /// </summary>
    /// <param name="containerPointer">The JSON Pointer of the container in the data.</param>
    /// <remarks>A drop that changes it crosses a block list boundary, which is a migration rather than a move.</remarks>
    public string RowPrefix(string containerPointer)
    {
        string prefix = "";
        string walked = "";
        foreach (string segment in JsonPointer.Parse(containerPointer))
        {
            if (JsonPointer.TryResolve(_document.Root, walked, out JsonNode? node) && node is JsonArray)
                prefix = JsonPointer.Child(walked, segment);
            walked = JsonPointer.Child(walked, segment);
        }
        return prefix;
    }

    /// <summary>
    /// True when a key can join the destination.
    /// </summary>
    /// <param name="toProperties">The JSON Pointer of the destination properties object in the schema.</param>
    /// <param name="toContainers">Every place in the data the destination stands for.</param>
    /// <param name="key">The key that would join.</param>
    /// <remarks>A key already in the destination refuses the drop, in the schema or in any row of the data.</remarks>
    public bool IsKeyFree(string toProperties, List<string> toContainers, string key)
    {
        if (JsonPointer.TryResolve(_document.SchemaRoot, JsonPointer.Child(toProperties, key), out _))
            return false;
        foreach (string container in toContainers)
        {
            if (JsonPointer.TryResolve(_document.Root, JsonPointer.Child(container, key), out _))
                return false;
        }
        return true;
    }

    /// <summary>
    /// A key nobody uses, built from a stem with a number added when needed.
    /// </summary>
    /// <param name="container">The JSON Pointer of the container in the data.</param>
    /// <param name="stem">The key to start from.</param>
    /// <remarks>A new field needs a key nobody uses, so the palette never collides with a key already there.</remarks>
    public string FreeKey(string container, string stem)
    {
        string key = stem;
        int suffix = 2;
        while (IsKeyTaken(container, key))
        {
            key = stem + suffix.ToString(CultureInfo.InvariantCulture);
            suffix++;
        }
        return key;
    }

    /// <summary>
    /// Moves a key to a slot beside a sibling, in the schema and in every row.
    /// </summary>
    /// <param name="properties">The JSON Pointer of the properties object in the schema.</param>
    /// <param name="container">The JSON Pointer of the container in the data.</param>
    /// <param name="key">The key that moves.</param>
    /// <param name="targetKey">The key it lands beside.</param>
    /// <param name="edge">Which slot it takes.</param>
    /// <returns>True when the key moved.</returns>
    public bool ReorderField(string properties, string container, string key, string targetKey, DropEdge edge)
    {
        if (edge == DropEdge.Into)
            return false;

        using (_document.BeginBatch())
        {
            if (!SlotKey(properties, key, targetKey, edge, EditTarget.Schema))
                return false;
            foreach (string row in Containers(container))
            {
                SlotKey(row, key, targetKey, edge, EditTarget.Data);
            }
        }
        return true;
    }

    /// <summary>
    /// Moves a key to a slot beside a sibling in one object.
    /// </summary>
    /// <param name="containerPointer">The JSON Pointer of the object that holds the key.</param>
    /// <param name="key">The key that moves.</param>
    /// <param name="targetKey">The key it lands beside.</param>
    /// <param name="edge">Which slot it takes.</param>
    /// <param name="target">Whether the edit lands on the schema or the data.</param>
    /// <returns>True when the key moved.</returns>
    /// <remarks>Move takes the key out then puts it back at the slot index, so the slot key differs by direction.</remarks>
    public bool SlotKey(string containerPointer, string key, string targetKey, DropEdge edge, EditTarget target)
    {
        JsonNode root = target == EditTarget.Schema ? _document.SchemaRoot : _document.Root;
        if (!JsonPointer.TryResolve(root, containerPointer, out JsonNode? node))
            return false;
        if (node is not JsonObject container)
            return false;

        List<string> keys = [];
        foreach (KeyValuePair<string, JsonNode?> property in container)
        {
            keys.Add(property.Key);
        }

        int fromIndex = keys.IndexOf(key);
        int targetIndex = keys.IndexOf(targetKey);
        if (fromIndex < 0 || targetIndex < 0)
            return false;

        int slot;
        if (edge == DropEdge.Above)
            slot = fromIndex > targetIndex ? targetIndex : targetIndex - 1;
        else
            slot = fromIndex < targetIndex ? targetIndex : targetIndex + 1;

        if (slot < 0 || slot >= keys.Count || keys[slot] == key)
            return false;

        _document.Move(
            JsonPointer.Child(containerPointer, key),
            JsonPointer.Child(containerPointer, keys[slot]),
            target);
        return true;
    }

    /// <summary>
    /// Takes a key out of one object and joins it to the end of another.
    /// </summary>
    /// <param name="fromContainerPointer">The JSON Pointer of the object the key leaves.</param>
    /// <param name="toContainerPointer">The JSON Pointer of the object the key joins.</param>
    /// <param name="key">The key that moves.</param>
    /// <param name="target">Whether the edit lands on the schema or the data.</param>
    /// <remarks>Across containers there is no Move, so the key is removed then inserted.</remarks>
    public void MoveKey(string fromContainerPointer, string toContainerPointer, string key, EditTarget target)
    {
        JsonNode root = target == EditTarget.Schema ? _document.SchemaRoot : _document.Root;
        if (!JsonPointer.TryResolve(root, JsonPointer.Child(fromContainerPointer, key), out JsonNode? value))
            return;

        JsonNode? moved = value?.DeepClone();
        _document.Remove(JsonPointer.Child(fromContainerPointer, key), target);
        _document.Insert(JsonPointer.Child(toContainerPointer, key), moved, target);
    }

    /// <summary>
    /// Carries the required rule of a key from one object to another.
    /// </summary>
    /// <param name="fromObjectPointer">The JSON Pointer of the object in the schema the key leaves.</param>
    /// <param name="toObjectPointer">The JSON Pointer of the object in the schema the key joins.</param>
    /// <param name="key">The key that moves.</param>
    /// <remarks>A field that leaves an object takes its required rule with it, or the rule would name a key nobody has.</remarks>
    public void MoveRequired(string fromObjectPointer, string toObjectPointer, string key)
    {
        string fromRequired = fromObjectPointer + "/required";
        if (!JsonPointer.TryResolve(_document.SchemaRoot, fromRequired, out JsonNode? node))
            return;
        if (node is not JsonArray required)
            return;

        int found = -1;
        for (int index = 0; index < required.Count; index++)
        {
            if (required[index] is JsonValue name && name.TryGetValue(out string? text) && text == key)
            {
                found = index;
                break;
            }
        }
        if (found < 0)
            return;

        _document.Remove(
            JsonPointer.Child(fromRequired, found.ToString(CultureInfo.InvariantCulture)),
            EditTarget.Schema);

        string toRequired = toObjectPointer + "/required";
        if (!JsonPointer.TryResolve(_document.SchemaRoot, toRequired, out _))
            _document.Insert(toRequired, new JsonArray(), EditTarget.Schema);
        _document.Insert(toRequired + "/-", JsonValue.Create(key), EditTarget.Schema);
    }

    /// <summary>
    /// Gives a key a new name and leaves it in the same slot.
    /// </summary>
    /// <param name="containerPointer">The JSON Pointer of the object that holds the key.</param>
    /// <param name="oldKey">The key as it reads now.</param>
    /// <param name="newKey">The key it takes.</param>
    /// <param name="target">Whether the edit lands on the schema or the data.</param>
    /// <remarks>There is no rename mutator, so a rename is remove, insert, then move back into the old slot.</remarks>
    public void RenameKey(string containerPointer, string oldKey, string newKey, EditTarget target)
    {
        JsonNode root = target == EditTarget.Schema ? _document.SchemaRoot : _document.Root;
        if (!JsonPointer.TryResolve(root, containerPointer, out JsonNode? node))
            return;
        if (node is not JsonObject container || !container.ContainsKey(oldKey))
            return;

        string? neighbour = KeyAfter(container, oldKey);
        JsonNode? value = container[oldKey]?.DeepClone();

        _document.Remove(JsonPointer.Child(containerPointer, oldKey), target);
        _document.Insert(JsonPointer.Child(containerPointer, newKey), value, target);
        if (neighbour is null)
            return;

        _document.Move(
            JsonPointer.Child(containerPointer, newKey),
            JsonPointer.Child(containerPointer, neighbour),
            target);
    }

    /// <summary>
    /// Follows a rename through the required list of an object.
    /// </summary>
    /// <param name="objectSchemaPointer">The JSON Pointer of the object in the schema.</param>
    /// <param name="oldKey">The key as it reads now.</param>
    /// <param name="newKey">The key it takes.</param>
    /// <remarks>The required list names keys, so a rename must follow it or the rule points at nothing.</remarks>
    public void RenameRequired(string objectSchemaPointer, string oldKey, string newKey)
    {
        string requiredPointer = objectSchemaPointer + "/required";
        if (!JsonPointer.TryResolve(_document.SchemaRoot, requiredPointer, out JsonNode? node))
            return;
        if (node is not JsonArray required)
            return;

        for (int index = 0; index < required.Count; index++)
        {
            if (required[index] is not JsonValue name || !name.TryGetValue(out string? text) || text != oldKey)
                continue;

            string slot = JsonPointer.Child(requiredPointer, index.ToString(CultureInfo.InvariantCulture));
            _document.Set(slot, JsonValue.Create(newKey), EditTarget.Schema);
            return;
        }
    }

    /// <summary>
    /// Follows a rename through the row-label rule of a list.
    /// </summary>
    /// <param name="objectSchemaPointer">The JSON Pointer of the row template in the schema.</param>
    /// <param name="oldKey">The key as it reads now.</param>
    /// <param name="newKey">The key it takes.</param>
    /// <remarks>The keyword names a key, so a rename must follow it or the rule points at nothing.</remarks>
    public void RenameRowLabel(string objectSchemaPointer, string oldKey, string newKey)
    {
        foreach (string pointer in RowLabelPointers(objectSchemaPointer, oldKey))
        {
            _document.Set(pointer, JsonValue.Create(newKey), EditTarget.Schema);
        }
    }

    /// <summary>
    /// Drops the row-label rule of a list when it names a key that is leaving.
    /// </summary>
    /// <param name="objectSchemaPointer">The JSON Pointer of the row template in the schema.</param>
    /// <param name="key">The key that leaves.</param>
    /// <remarks>A rule naming a key nobody has would leave every row on its index with no reason on screen.</remarks>
    public void DropRowLabel(string objectSchemaPointer, string key)
    {
        foreach (string pointer in RowLabelPointers(objectSchemaPointer, key))
        {
            _document.Remove(pointer, EditTarget.Schema);
        }
    }

    // The keywords naming this key, on the row shape or on the list above it. The rule is
    // written on the list, and a shape from a hand written schema may carry its own.
    private List<string> RowLabelPointers(string objectSchemaPointer, string key)
    {
        List<string> candidates = [objectSchemaPointer];
        if (JsonPointer.LastSegment(objectSchemaPointer) == "items")
            candidates.Add(JsonPointer.Parent(objectSchemaPointer));

        List<string> found = [];
        foreach (string candidate in candidates)
        {
            string pointer = candidate + "/x-row-label";
            if (!JsonPointer.TryResolve(_document.SchemaRoot, pointer, out JsonNode? node))
                continue;
            if (node is JsonValue value && value.TryGetValue(out string? named) && named == key)
                found.Add(pointer);
        }
        return found;
    }

    // endsOnKey is false when the pointer ends on an array row rather than an object key.
    private bool TrySchemaPointer(string dataPointer, out string schemaPointer, out bool endsOnKey)
    {
        schemaPointer = "";
        FieldSchema? schema = _document.Schema;
        string walked = "";
        endsOnKey = false;

        foreach (string segment in JsonPointer.Parse(dataPointer))
        {
            if (schema is null)
                return false;

            if (schema.Kind == FieldKind.Object)
            {
                schemaPointer = JsonPointer.Child(schemaPointer + "/properties", segment);
                endsOnKey = true;
            }
            else if (schema.Kind == FieldKind.Array)
            {
                schemaPointer = schemaPointer + "/items";
                endsOnKey = false;
            }
            else
            {
                return false;
            }

            walked = JsonPointer.Child(walked, segment);
            schema = _document.FindSchema(walked);
        }

        return schema is not null;
    }

    private bool IsKeyTaken(string container, string key)
    {
        string pointer = JsonPointer.Child(container, key);
        if (_document.FindSchema(pointer) is not null)
            return true;
        return JsonPointer.TryResolve(_document.Root, pointer, out _);
    }

    // The key that holds the slot after this one, or null when this key is last.
    private static string? KeyAfter(JsonObject container, string key)
    {
        bool found = false;
        foreach (KeyValuePair<string, JsonNode?> property in container)
        {
            if (found)
                return property.Key;
            if (property.Key == key)
                found = true;
        }
        return null;
    }
}
