/** @type {import('../../types.js').AXObjectModelDefinition} */
const ImageMapRole = {
  relatedConcepts: [
    {
      module: 'HTML',
      concept: {
        name: 'img',
        attributes: [
          {
            name: 'usemap',
          },
        ],
      },
    },
  ],
  type: 'structure',
};

export default ImageMapRole;
